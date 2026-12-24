import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { expedienteConMetadatos, expedienteConTexto, expedienteVigente } from "@/db/expediente";
import { documentosBiblioteca } from "@/db/schema";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { huellaTexto, VERSION_INDICE } from "@/lib/ai/recuperacion";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { tramoDeTexto } from "@/features/expediente/data/tramo-de-texto";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";
import { buscarFragmentos } from "./buscar-fragmentos";
import { herramientaBuscarEnExpediente } from "./herramientas-expediente";
import { expedienteBuscable, herramientaLeerDocumento } from "./leer-documento-expediente";
import { conTextoGuardado } from "./textos-expediente";

vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));

const opciones = { toolCallId: "leer", messages: [], context: {} };

const paginas = Array.from({ length: 30 }, (_, i) => `[Página ${i + 1}]\n` + `Contenido de la página ${i + 1} con matrícula rural. `.repeat(40)).join("\n");
const TEXTO = "Portada del documento técnico\n" + paginas + "\nAnexo final: cronograma de ejecución";

async function proyectoConTexto(textos: Record<string, string | null>, { indexar = true } = {}) {
  const { id: proyectoId } = await crearProyecto();
  for (const [nombre, texto] of Object.entries(textos)) {
    const doc = await crearDocumentoConVersion(proyectoId, nombre);
    await guardarTextoDocumento({ versionId: doc.versionId, version: VERSION_EXTRACCION, estado: texto ? "texto" : "no_legible", paginas: 30, texto, sha256: nombre });
    if (texto && indexar) await indexarVersion(doc.versionId);
  }
  return proyectoId;
}

describe("lectura del expediente sin cargar el texto", () => {
  it("tramoDeTexto da el pedazo y la página como leerTramo con el texto entero", async () => {
    const proyectoId = await proyectoConTexto({ "Documento técnico.pdf": TEXTO });
    const [doc] = await expedienteConMetadatos(proyectoId);
    for (const desde of [0, 1, 29, 30, 31, 2_000, 15_000, TEXTO.length - 10, TEXTO.length, TEXTO.length + 50]) {
      const parte = await tramoDeTexto(doc.versionId, desde, 101);
      const inicio = Math.min(desde, TEXTO.length);
      expect(parte, `desde ${desde}`).toMatchObject({ texto: TEXTO.slice(inicio, inicio + 101), inicio, total: TEXTO.length, previo: inicio ? TEXTO[inicio - 1] : "" });
      const pagina = leerTramo(TEXTO, { desde, max: 1 }).paginas?.split(" a ")[0];
      expect(parte!.pagina, `desde ${desde}`).toBe(pagina ? Number(pagina) : null);
    }
  });

  it("el expediente del turno trae los metadatos sin el texto, y las herramientas leen igual", async () => {
    const proyectoId = await proyectoConTexto({ "Documento técnico.pdf": TEXTO, "Escaneo.pdf": null });
    const documentos = await expedienteConMetadatos(proyectoId);
    expect(documentos.map((d) => d.texto)).toEqual([
      expect.objectContaining({ caracteres: TEXTO.length, huella: huellaTexto(TEXTO), indice: VERSION_INDICE, inicio: TEXTO.slice(0, 600) }),
      expect.objectContaining({ caracteres: null, huella: null, inicio: null }),
    ]);
    expect(documentos[0].texto).not.toHaveProperty("texto");

    const expediente = expedienteBuscable(documentos);
    expect(expediente.sinTexto).toEqual(["Escaneo.pdf"]);
    expect(expediente.indexadas).toHaveLength(1);
    const [version] = expediente.buscables;
    for (const desde of [0, 5_000, 40_000]) {
      expect(await expediente.leer(version, { desde, max: 12_000 })).toEqual(leerTramo(TEXTO, { desde, max: 12_000 }));
    }
    expect(await expediente.textos([version])).toEqual([{ documento: version.documento, titulo: "Documento técnico.pdf", version: null, texto: TEXTO }]);

    const leer = herramientaLeerDocumento(documentos).execute!;
    expect(await leer({ documento: "documento tecnico", desde: 30_000 }, opciones)).toEqual({ documento: "Documento técnico.pdf", ...leerTramo(TEXTO, { desde: 30_000 }) });
    expect(await leer({ documento: "Documento técnico.pdf", desdeTexto: "Anexo final" }, opciones)).toEqual({
      documento: "Documento técnico.pdf", ...leerTramo(TEXTO, { desdeTexto: "Anexo final" }),
    });
    expect(await leer({ documento: "Escaneo" }, opciones)).toMatchObject({ error: expect.stringContaining("no tiene texto legible") });
  });

  it("la primera búsqueda indexa los textos que faltan y busca en Postgres", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const proyectoId = await proyectoConTexto({ "Documento técnico.pdf": TEXTO, "Anexo.pdf": "Cronograma de obra del anexo" }, { indexar: false });
    const expediente = expedienteBuscable(await expedienteConMetadatos(proyectoId));
    expect(expediente.indexadas).toBeUndefined();
    const salida = await herramientaBuscarEnExpediente(expediente).execute!({ consulta: "cronograma" }, opciones);
    const indexadas = expedienteBuscable(await expedienteConMetadatos(proyectoId)).indexadas;
    expect(indexadas?.map((v) => v.titulo)).toEqual(["Documento técnico.pdf", "Anexo.pdf"]);
    expect(salida).toEqual(await buscarFragmentos(indexadas!, "cronograma"));
  });

  it("conTextoGuardado agrega el texto a los metadatos para el chat con un expediente chico", async () => {
    const proyectoId = await proyectoConTexto({ "Documento técnico.pdf": TEXTO, "Escaneo.pdf": null });
    const documentos = await conTextoGuardado(await expedienteConMetadatos(proyectoId));
    expect(documentos.map((d) => d.texto?.texto ?? null)).toEqual([TEXTO, null]);
  });
});

describe("documentos de la biblioteca de referencia en el expediente", () => {
  it("reconoce por su huella los que leen los agentes o publica la ART, no los que el equipo subió para Hugo", async () => {
    const base = { descripcion: "", categoria: "normativa" as const, archivo: "a.pdf", mimeType: "application/pdf", tamanoBytes: 1 };
    await db.insert(documentosBiblioteca).values([
      { ...base, storagePath: "a", slug: "manual", titulo: "Manual Operativo", version: "6", sha256: "h-manual", usos: ["evaluador", "chat"] },
      { ...base, storagePath: "b", slug: "anexo-art", titulo: "Anexo 5", sha256: "h-art", fuenteExterna: "art-oxi-tradicional" },
      { ...base, storagePath: "c", slug: "propio", titulo: "Nota del equipo", sha256: "h-propio" },
    ]);
    const { id: proyectoId } = await crearProyecto();
    for (const sha of ["h-manual", "h-art", "h-propio", null]) await crearDocumentoConVersion(proyectoId, `${sha}.pdf`, sha);

    const esperado = ["Manual Operativo, versión 6", "Anexo 5", null, null];
    for (const leer of [expedienteVigente, expedienteConTexto, expedienteConMetadatos]) {
      const documentos = await leer(proyectoId);
      const porNombre = new Map(documentos.map((d) => [d.nombre, d.referencia]));
      expect(["h-manual.pdf", "h-art.pdf", "h-propio.pdf", "null.pdf"].map((n) => porNombre.get(n)), leer.name).toEqual(esperado);
    }
  });
});

it("mide las posiciones de los lotes como JavaScript sin devolver el contenido", async () => {
  const texto = "Póliza 📄 de obra 🏗️ y valor en pesos";
  const proyectoId = await proyectoConTexto({ "Obra.pdf": texto, "Escaneado.pdf": null }, { indexar: false });
  const docs = await expedienteConMetadatos(proyectoId, { medirUtf16: true });
  const obra = docs.find((d) => d.nombre === "Obra.pdf")!;
  expect(obra.texto).toMatchObject({ longitudUtf16: texto.length, caracteres: [...texto].length, huella: huellaTexto(texto) });
  expect(obra.texto).not.toHaveProperty("texto");
  expect(docs.find((d) => d.nombre === "Escaneado.pdf")?.texto?.longitudUtf16).toBeNull();
});
