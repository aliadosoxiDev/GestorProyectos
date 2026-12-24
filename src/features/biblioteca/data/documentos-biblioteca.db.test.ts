import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { crearUsuario } from "@test/db/fixtures";
import { listarDocumentosBiblioteca } from "@/features/referencia/data/listar-documentos-biblioteca";
import { obtenerDocumentoSubidoPorSlug } from "@/features/referencia/data/obtener-documento-subido-por-slug";
import { obtenerTextoBiblioteca } from "@/features/referencia/data/obtener-texto-biblioteca";
import { obtenerTextosBiblioteca } from "@/features/referencia/data/obtener-textos-biblioteca";
import { actualizarDocumentoBiblioteca } from "./actualizar-documento-biblioteca";
import { actualizarSincronizacionBiblioteca } from "./actualizar-sincronizacion-biblioteca";
import { buscarPorHuella } from "./buscar-por-huella";
import { crearCarpetaBiblioteca } from "./crear-carpeta-biblioteca";
import { listarCarpetasBiblioteca } from "./listar-carpetas-biblioteca";
import { crearDocumentoBiblioteca } from "./crear-documento-biblioteca";
import { eliminarDocumentoBiblioteca } from "./eliminar-documento-biblioteca";
import { guardarClasificacionBiblioteca } from "./guardar-clasificacion-biblioteca";
import { guardarDocumentoSincronizado } from "./guardar-documento-sincronizado";
import { listarSeccionesBiblioteca } from "@/features/referencia/data/listar-secciones-biblioteca";
import { obtenerTextosSecciones } from "@/features/referencia/data/obtener-textos-secciones";
import { guardarSeccionesBiblioteca, guardarTextoBiblioteca, type TextoBiblioteca } from "./guardar-texto-biblioteca";
import { listarVersionesTexto } from "./listar-versiones-texto";
import { listarSinSecciones } from "./listar-sin-secciones";
import { listarDocumentosFuente } from "./listar-documentos-fuente";
import { listarProyectosBiblioteca } from "./listar-proyectos-biblioteca";
import { marcarDocumentosVerificados } from "./marcar-documentos-verificados";
import { marcarExtraccionFallida } from "./marcar-extraccion-fallida";
import { obtenerArchivoBiblioteca } from "./obtener-archivo-biblioteca";
import { obtenerParaClasificar } from "./obtener-para-clasificar";
import { obtenerSincronizacionBiblioteca } from "./obtener-sincronizacion-biblioteca";
import { publicarTextoSinClasificar } from "./publicar-texto-sin-clasificar";
import { slugsOcupados } from "./slugs-ocupados";

function insertar(slug: string) {
  return crearDocumentoBiblioteca({
    slug,
    titulo: "Concepto tributario",
    descripcion: "Concepto del tributarista sobre autorretención en OXI-R.",
    categoria: "conceptos",
    archivo: "concepto.pdf",
    storagePath: `referencia/app/${crypto.randomUUID()}-concepto.pdf`,
    mimeType: "application/pdf",
    tamanoBytes: 1_000,
  });
}

/** Guarda un texto sin secciones, salvo que la prueba las pida. */
function guardarTexto(id: string, texto: Omit<TextoBiblioteca, "secciones"> & Partial<Pick<TextoBiblioteca, "secciones">>) {
  return guardarTextoBiblioteca(id, { secciones: [], ...texto });
}

/** Lo que extrae la sincronización de un archivo de la ART antes de guardarlo. */
function extraccion(texto: string, secciones: TextoBiblioteca["secciones"] = []) {
  return { estado: "texto" as const, versionExtraccion: 3, paginas: 2, texto, tokens: texto.length, secciones };
}

const ANEXO_9 = {
  slug: "anexo-9-oxi-r-carta-prefactibilidad",
  titulo: "Anexo 9. Carta prefactibilidad",
  descripcion: "Formato oficial de carta.",
  categoria: "plantillas" as const,
  version: "1.0",
  modalidades: ["oxi_reconstruccion" as const],
  opciones: null,
  fases: ["prefactibilidad" as const],
  usos: ["formulador" as const, "chat" as const],
  archivo: "anexo-9.docx",
  storagePath: "referencia/app/art/anexo-9-oxi-r-carta-prefactibilidad-1111111111111111.docx",
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  tamanoBytes: 12_000,
  sha256: "1".repeat(64),
  fuenteExterna: "art-oxi-r",
  origenUrl: "https://www.renovacionterritorio.gov.co/sites/default/files/inline-files/anexo-9.docx",
  origenEntidadId: "uuid-9",
  origenEtag: '"etag-1"',
  origenLastModified: "Wed, 21 Oct 2026 20:21:42 GMT",
  ahora: new Date("2026-12-17T11:00:00Z"),
  extraccion: extraccion("Carta de presentación, versión 1."),
};

async function nuevo(slug: string) {
  const fila = await insertar(slug);
  if (!fila) throw new Error(`El slug ${slug} ya estaba tomado`);
  return fila;
}

describe("documentos de la biblioteca contra Postgres", () => {
  it("se crea sin texto y lo recibe al extraerlo", async () => {
    const { id, slug } = await nuevo("concepto-tributario");

    const antes = await obtenerDocumentoSubidoPorSlug(slug);
    expect(antes).toMatchObject({ estado: null, tokens: 0, modalidades: null });
    expect(antes).not.toHaveProperty("texto");
    expect(await obtenerArchivoBiblioteca(id)).toMatchObject({ archivo: "concepto.pdf", mimeType: "application/pdf" });

    await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 3, texto: "La autorretención...", tokens: 7, sha256: "abc" });

    expect(await obtenerTextoBiblioteca(id)).toBe("La autorretención...");
    const [fila] = await listarDocumentosBiblioteca();
    expect(fila).toMatchObject({ slug, estado: "texto", paginas: 3, tokens: 7, sha256: "abc" });
    expect(fila).not.toHaveProperty("texto");
  });

  it("trae los textos de varios archivos en una consulta, sin los que aún no tienen texto", async () => {
    const conTexto = await nuevo("concepto-con-texto");
    const sinTexto = await nuevo("concepto-sin-texto");
    await guardarTexto(conTexto.id, { estado: "texto", versionExtraccion: 3, paginas: 1, texto: "Pólizas", tokens: 2, sha256: "a" });

    const textos = await obtenerTextosBiblioteca([conTexto.id, sinTexto.id, crypto.randomUUID()]);

    expect([...textos]).toEqual([[conTexto.id, "Pólizas"]]);
    expect((await obtenerTextosBiblioteca([])).size).toBe(0);
  });

  it("si el slug ya está tomado no inserta y devuelve null, para que la acción elija otro", async () => {
    await nuevo("concepto");

    expect(await insertar("concepto")).toBeNull();
    expect(await listarDocumentosBiblioteca()).toHaveLength(1);
  });

  it("encuentra los slugs ocupados con su número, sin confundir los que solo empiezan igual", async () => {
    await nuevo("concepto");
    await nuevo("concepto-2");
    await nuevo("conceptos-varios");

    expect((await slugsOcupados("concepto")).sort()).toEqual(["concepto", "concepto-2"]);
  });

  it("actualiza los metadatos y guarda el alcance como arreglo", async () => {
    const { id, slug } = await nuevo("concepto");
    await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 1, texto: "Contenido", tokens: 3, sha256: "abc" });

    const ok = await actualizarDocumentoBiblioteca(slug, {
      titulo: "Concepto tributario OXI-R",
      descripcion: "Anticipo del impuesto y autorretención en OXI-R.",
      categoria: "conceptos",
      version: "dic. 2026",
      bpin: "20260214000011",
      proyecto: null,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
      usos: ["evaluador" as const, "chat" as const],
    });

    expect(ok).toBe(true);
    expect(await obtenerDocumentoSubidoPorSlug(slug)).toMatchObject({
      titulo: "Concepto tributario OXI-R",
      version: "dic. 2026",
      bpin: "20260214000011",
      proyecto: null,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      usos: ["evaluador", "chat"],
    });
    expect(
      await actualizarDocumentoBiblioteca("no-existe", {
        titulo: "x",
        descripcion: "x",
        categoria: "conceptos",
        version: null,
        bpin: null,
        proyecto: null,
        modalidades: null,
        opciones: null,
        fases: null,
        usos: ["chat" as const],
      }),
    ).toBe(false);
  });

  it("lista cada proyecto una vez con su categoría, sin los archivos que no tienen proyecto", async () => {
    const metadatos = {
      descripcion: "Certificado firmado del proyecto del SENA en Pensilvania.",
      categoria: "propios" as const,
      version: null,
      bpin: null,
      modalidades: null,
      opciones: null,
      fases: null,
      usos: ["chat" as const],
    };
    for (const [slug, proyecto] of [["uso-suelo", "Sede SENA Pensilvania"], ["pbot", "Sede SENA Pensilvania"], ["suelto", null]] as const) {
      const { id } = await nuevo(slug);
      await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 1, texto: "Texto", tokens: 1, sha256: slug });
      await actualizarDocumentoBiblioteca(slug, { ...metadatos, titulo: slug, proyecto });
    }

    expect(await listarProyectosBiblioteca()).toEqual([{ categoria: "propios", proyecto: "Sede SENA Pensilvania" }]);
  });

  it("crea una carpeta de proyecto una sola vez y Hugo la ve aunque esté vacía", async () => {
    const creadoPor = await crearUsuario();
    await crearCarpetaBiblioteca({ categoria: "propios", nombre: "Vía Mistrató", creadoPor });
    await crearCarpetaBiblioteca({ categoria: "propios", nombre: "Vía Mistrató", creadoPor });
    await crearCarpetaBiblioteca({ categoria: "aprobados", nombre: "Vía Mistrató", creadoPor });

    expect(await listarCarpetasBiblioteca()).toHaveLength(2);
    expect(await listarProyectosBiblioteca()).toEqual(
      expect.arrayContaining([
        { categoria: "propios", proyecto: "Vía Mistrató" },
        { categoria: "aprobados", proyecto: "Vía Mistrató" },
      ]),
    );
  });

  it("al retirarlo devuelve la ruta del original para borrarlo de Storage", async () => {
    const { slug } = await nuevo("concepto");
    const fila = await obtenerDocumentoSubidoPorSlug(slug);

    expect(await eliminarDocumentoBiblioteca(slug)).toBe(fila!.storagePath);
    expect(await obtenerDocumentoSubidoPorSlug(slug)).toBeNull();
    expect(await eliminarDocumentoBiblioteca(slug)).toBeNull();
  });

  it("si la extracción falla queda dañado, sin pisar un texto ya guardado", async () => {
    const pendiente = await nuevo("pendiente");
    const leido = await nuevo("leido");
    await guardarTexto(leido.id, { estado: "texto", versionExtraccion: 2, paginas: 1, texto: "Hola", tokens: 2, sha256: "abc" });

    await marcarExtraccionFallida(pendiente.id);
    await marcarExtraccionFallida(leido.id);

    expect(await obtenerDocumentoSubidoPorSlug("pendiente")).toMatchObject({ estado: "danado" });
    expect(await obtenerDocumentoSubidoPorSlug("leido")).toMatchObject({ estado: "texto" });
  });

  it("guarda el texto en espera de clasificación, aplica la ubicación de Hugo y publica", async () => {
    const { id, slug } = await nuevo("manual-nuevo");

    await guardarTexto(id, {
      estado: null,
      versionExtraccion: 2,
      paginas: 10,
      texto: "Manual operativo de Obras por Impuestos para la Reconstrucción.",
      tokens: 20,
      sha256: "xyz",
    });

    const pendiente = await obtenerParaClasificar(id);
    expect(pendiente).toMatchObject({ id, estado: null, texto: "Manual operativo de Obras por Impuestos para la Reconstrucción." });

    const ok = await guardarClasificacionBiblioteca(id, {
      titulo: "Manual Operativo OXI-R",
      descripcion: "Lineamientos operativos de la ART para proyectos OXI-R.",
      categoria: "normativa",
      version: "2026",
      bpin: null,
      proyecto: null,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
    });
    expect(ok).toBe(true);
    expect(await obtenerDocumentoSubidoPorSlug(slug)).toMatchObject({
      titulo: "Manual Operativo OXI-R",
      categoria: "normativa",
      version: "2026",
      modalidades: ["oxi_reconstruccion"],
      estado: "texto",
    });
  });

  it("no deja editar mientras Hugo lo ubica ni deja que la clasificación pise lo ya publicado", async () => {
    const { id, slug } = await nuevo("en-lectura");
    const metadatos = {
      titulo: "Editado a mano",
      descripcion: "Descripción escrita por el equipo.",
      categoria: "normativa" as const,
      version: null,
      bpin: null,
      proyecto: null,
      modalidades: null,
      opciones: null,
      fases: null,
      usos: ["chat" as const],
    };

    // Sin estado: Hugo todavía lo está ubicando.
    expect(await actualizarDocumentoBiblioteca(slug, metadatos)).toBe(false);

    await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 1, texto: "Contenido", tokens: 3, sha256: "abc" });
    expect(await actualizarDocumentoBiblioteca(slug, metadatos)).toBe(true);

    // Un reintento tardío de la clasificación no pisa lo editado.
    expect(await guardarClasificacionBiblioteca(id, { ...metadatos, titulo: "Lo que propuso Hugo" })).toBe(false);
    expect(await obtenerDocumentoSubidoPorSlug(slug)).toMatchObject({ titulo: "Editado a mano" });
  });

  it("publica el texto extraído si falla la clasificación posterior sin marcarlo dañado", async () => {
    const conTexto = await nuevo("con-texto");
    const sinTexto = await nuevo("sin-texto");
    await guardarTexto(conTexto.id, {
      estado: null,
      versionExtraccion: 2,
      paginas: 2,
      texto: "Contenido útil ya extraído.",
      tokens: 9,
      sha256: "123",
    });

    expect(await publicarTextoSinClasificar(conTexto.id, "Documento subido a la biblioteca.")).toBe(true);
    expect(await publicarTextoSinClasificar(sinTexto.id, "Documento subido a la biblioteca.")).toBe(false);
    expect(await obtenerDocumentoSubidoPorSlug("con-texto")).toMatchObject({
      estado: "texto",
      descripcion: "Documento subido a la biblioteca.",
    });
  });

  it("la ubicación queda pendiente hasta que Hugo la elige o el equipo la edita", async () => {
    const metadatos = {
      titulo: "Resolución ART",
      descripcion: "Resolución de la ART sobre requisitos habilitantes.",
      categoria: "normativa" as const,
      version: null,
      bpin: null,
      proyecto: null,
      modalidades: null,
      opciones: null,
      fases: null,
      usos: ["chat" as const],
    };
    const texto = { versionExtraccion: 2, paginas: 1, texto: "Contenido", tokens: 3, sha256: "abc" };
    const [porHugo, sinClasificar, escaneado] = await Promise.all(
      ["por-hugo", "sin-clasificar", "escaneado"].map(async (slug) => {
        const fila = await crearDocumentoBiblioteca({
          slug,
          titulo: slug,
          descripcion: "Hugo está leyendo el archivo para ubicarlo en la biblioteca.",
          categoria: "conceptos",
          archivo: `${slug}.pdf`,
          storagePath: `referencia/app/${crypto.randomUUID()}-${slug}.pdf`,
          mimeType: "application/pdf",
          tamanoBytes: 1_000,
          ubicacionPendiente: true,
        });
        return fila!;
      }),
    );

    await guardarTexto(porHugo.id, { ...texto, estado: null });
    await guardarClasificacionBiblioteca(porHugo.id, metadatos);
    await guardarTexto(sinClasificar.id, { ...texto, estado: null });
    await publicarTextoSinClasificar(sinClasificar.id, "Documento subido a la biblioteca.");
    await guardarTexto(escaneado.id, { ...texto, estado: "sin_texto", texto: null });

    expect(await obtenerDocumentoSubidoPorSlug("por-hugo")).toMatchObject({ ubicacionPendiente: false });
    expect(await obtenerDocumentoSubidoPorSlug("sin-clasificar")).toMatchObject({ ubicacionPendiente: true });
    expect(await obtenerDocumentoSubidoPorSlug("escaneado")).toMatchObject({ ubicacionPendiente: true });

    expect(await actualizarDocumentoBiblioteca("escaneado", metadatos)).toBe(true);
    expect(await obtenerDocumentoSubidoPorSlug("escaneado")).toMatchObject({ ubicacionPendiente: false, categoria: "normativa" });
  });

  it("encuentra un archivo ya subido por su huella SHA-256", async () => {
    const huella = "a".repeat(64);
    const { id, slug } = await nuevo("concepto-repetido");
    await guardarTexto(id, {
      estado: "texto",
      versionExtraccion: 2,
      paginas: 1,
      texto: "Contenido",
      tokens: 3,
      sha256: huella,
    });

    expect(await buscarPorHuella(huella)).toMatchObject([{ id, slug, titulo: "Concepto tributario", estado: "texto" }]);
    expect(await buscarPorHuella("b".repeat(64))).toEqual([]);
  });

  it("sincroniza, actualiza y marca como retirados los anexos de una fuente oficial", async () => {
    const t1 = new Date("2026-12-17T11:00:00Z");
    const ruta1 = `referencia/app/${crypto.randomUUID()}-anexo-9.docx`;
    const creado = await guardarDocumentoSincronizado({
      slug: "anexo-9-oxi-r-carta-prefactibilidad",
      titulo: "Anexo 9. Carta prefactibilidad",
      descripcion: "Formato oficial de carta.",
      categoria: "plantillas",
      version: "1.0",
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: ["prefactibilidad"],
      usos: ["formulador", "chat"],
      archivo: "anexo-9.docx",
      storagePath: ruta1,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      tamanoBytes: 12_000,
      sha256: "1".repeat(64),
      fuenteExterna: "art-oxi-r",
      origenUrl: "https://www.renovacionterritorio.gov.co/sites/default/files/inline-files/anexo-9.docx",
      origenEntidadId: "uuid-9",
      origenEtag: '"etag-1"',
      origenLastModified: "Wed, 21 Oct 2026 20:21:42 GMT",
      ahora: t1,
      extraccion: extraccion("Carta, versión 1."),
    });
    expect(creado).toMatchObject({ slug: "anexo-9-oxi-r-carta-prefactibilidad", nuevo: true, storagePathAnterior: null });
    if (creado.conflicto) throw new Error("No debía chocar");

    const t2 = new Date("2026-12-18T11:00:00Z");
    const ruta2 = `referencia/app/${crypto.randomUUID()}-anexo-9-v2.docx`;
    const actualizado = await guardarDocumentoSincronizado({
      slug: "anexo-9-oxi-r-carta-prefactibilidad",
      titulo: "Anexo 9. Carta prefactibilidad v2",
      descripcion: "Formato oficial de carta.",
      categoria: "plantillas",
      version: "2.0",
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: ["prefactibilidad"],
      usos: ["evaluador"],
      archivo: "anexo-9-v2.docx",
      storagePath: ruta2,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      tamanoBytes: 14_000,
      sha256: "2".repeat(64),
      fuenteExterna: "art-oxi-r",
      origenUrl: "https://www.renovacionterritorio.gov.co/sites/default/files/inline-files/anexo-9-v2.docx",
      origenEntidadId: "uuid-9-v2",
      origenEtag: '"etag-2"',
      origenLastModified: "Thu, 17 Dec 2026 10:00:00 GMT",
      ahora: t2,
      extraccion: extraccion("Carta, versión 2."),
    });
    expect(actualizado).toMatchObject({ id: creado.id, nuevo: false, storagePathAnterior: ruta1 });

    const deFuente = await listarDocumentosFuente("art-oxi-r");
    expect(deFuente).toHaveLength(1);
    expect(deFuente[0]).toMatchObject({
      slug: "anexo-9-oxi-r-carta-prefactibilidad",
      origenEtag: '"etag-2"',
      retiradoDeFuente: false,
    });

    const t3 = new Date("2026-12-19T11:00:00Z");
    await marcarDocumentosVerificados({ vigentes: [], retirados: [creado.id], ahora: t3 });
    expect((await listarDocumentosFuente("art-oxi-r"))[0]).toMatchObject({ retiradoDeFuente: true, verificadoEn: t3 });

    await actualizarSincronizacionBiblioteca({
      fuente: "art-oxi-r",
      urlPagina: "https://www.renovacionterritorio.gov.co/obras-por-impuestos-para-la-reconstruccion",
      estado: "ok",
      ultimaVerificacionEn: t3,
      ultimoCambioEn: t2,
      totalDocumentos: 21,
      nuevosUltimoCiclo: 0,
      actualizadosUltimoCiclo: 1,
      error: null,
    });
    expect(await obtenerSincronizacionBiblioteca("art-oxi-r")).toMatchObject({
      estado: "ok",
      totalDocumentos: 21,
      actualizadosUltimoCiclo: 1,
      error: null,
    });
  });

  it("publica los productos con el Excel y conserva los retirados aunque se repita la fecha", async () => {
    const doc = { ...ANEXO_9, fuenteExterna: "dnp-mga", slug: "dnp-productos", version: "2025-04-14" };
    const producto = {
      codigo: "9901001", sector: "99", sectorNombre: "Sector", programa: "9901", programaNombre: "Programa",
      nombre: "Nombre", descripcion: "", medidoA: "Número", nacional: true, territorial: true, tipologias: ["A"],
    };
    const indicador = { codigo: "990100100", productoCodigo: producto.codigo, nombre: "Indicador", unidad: "Número", principal: true };
    const productos = { version: doc.version, productos: [producto, { ...producto, codigo: "9901002" }], indicadores: [indicador] };
    await guardarDocumentoSincronizado({ ...doc, catalogo: { productos } });
    await guardarDocumentoSincronizado({
      ...doc, sha256: "b".repeat(64),
      catalogo: { productos: { ...productos, productos: [{ ...producto, nombre: "Corregido" }] } },
    });
    expect(await db.query.catalogoProductosDnp.findMany()).toEqual(expect.arrayContaining([
      expect.objectContaining({ codigo: "9901001", vigente: true, nombre: "Corregido" }),
      expect.objectContaining({ codigo: "9901002", vigente: false }),
    ]));
    expect(await guardarDocumentoSincronizado({ ...doc, fuenteExterna: "art-oxi-r" })).toMatchObject({ conflicto: true });
    expect(await listarDocumentosFuente("dnp-mga")).toMatchObject([{ sha256: "b".repeat(64) }]);
  });

  it("una actualización de la ART respeta quién lee el documento", async () => {
    await guardarDocumentoSincronizado(ANEXO_9);
    await guardarDocumentoSincronizado({ ...ANEXO_9, usos: ["chat"], sha256: "2".repeat(64), ahora: new Date("2026-12-18T11:00:00Z") });

    expect(await listarDocumentosBiblioteca()).toEqual([expect.objectContaining({ slug: ANEXO_9.slug, usos: ["formulador", "chat"] })]);
  });

  it("una actualización de la ART guarda el texto y las secciones nuevas con el binario, sin pasar por un estado sin texto", async () => {
    const seccion = (id: string, texto: string) => ({ id, titulo: id, paginas: [1, 2] as [number, number], tokens: texto.length, texto });
    const anexo1 = { ...ANEXO_9, slug: "anexo-1-oxi-r-requisitos-viabilidad", storagePath: "referencia/app/art/anexo-1-v1.pdf" };
    const creado = await guardarDocumentoSincronizado({ ...anexo1, extraccion: extraccion("Versión 1", [seccion("01-agua", "Agua v1"), seccion("02-energia", "Energía v1")]) });
    if (creado.conflicto) throw new Error("No debía chocar");

    await guardarDocumentoSincronizado({
      ...anexo1,
      storagePath: "referencia/app/art/anexo-1-v2.pdf",
      sha256: "2".repeat(64),
      extraccion: extraccion("Versión 2", [seccion("01-agua", "Agua v2")]),
    });

    expect(await listarDocumentosBiblioteca()).toEqual([
      expect.objectContaining({ id: creado.id, estado: "texto", sha256: "2".repeat(64), storagePath: "referencia/app/art/anexo-1-v2.pdf", tokens: 9 }),
    ]);
    expect(await obtenerTextoBiblioteca(creado.id)).toBe("Versión 2");
    expect(await listarSeccionesBiblioteca()).toEqual([expect.objectContaining({ documentoId: creado.id, seccion: "01-agua" })]);
    expect(await obtenerTextosSecciones([{ documentoId: creado.id, seccion: "01-agua" }])).toEqual(new Map([[`${creado.id}/01-agua`, "Agua v2"]]));
  });

  it("la sincronización no pisa un archivo que el equipo subió con el mismo id", async () => {
    const { id } = await nuevo(ANEXO_9.slug);

    expect(await guardarDocumentoSincronizado(ANEXO_9)).toEqual({ conflicto: true, slug: ANEXO_9.slug });
    expect(await obtenerArchivoBiblioteca(id)).toMatchObject({ archivo: "concepto.pdf" });
  });

  it("guarda las secciones con el texto y las reemplaza cuando llega un texto nuevo", async () => {
    const { id, slug } = await nuevo("anexo-1-requisitos-viabilidad");
    const seccion = (n: number, texto: string) => ({ id: `0${n}-linea`, titulo: `${n}. LÍNEA`, paginas: [n, n + 1] as [number, number], tokens: n, texto });

    await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 9, texto: "Todo", tokens: 9, sha256: "a", secciones: [seccion(1, "Agua"), seccion(2, "Energía")] });
    expect(await listarSinSecciones([slug])).toEqual([]);
    expect(await listarSeccionesBiblioteca()).toEqual([
      expect.objectContaining({ documentoId: id, seccion: "01-linea", paginaDesde: 1, paginaHasta: 2 }),
      expect.objectContaining({ documentoId: id, seccion: "02-linea" }),
    ]);
    const textos = await obtenerTextosSecciones([{ documentoId: id, seccion: "02-linea" }]);
    expect(textos.get(`${id}/02-linea`)).toBe("Energía");

    await guardarTexto(id, { estado: "texto", versionExtraccion: 2, paginas: 9, texto: "Nuevo", tokens: 9, sha256: "b" });
    expect(await listarSeccionesBiblioteca()).toEqual([]);
    expect(await listarSinSecciones([slug])).toEqual([{ id, slug, texto: "Nuevo" }]);

    await guardarSeccionesBiblioteca(id, [seccion(3, "Salud")]);
    expect((await listarSeccionesBiblioteca()).map((s) => s.seccion)).toEqual(["03-linea"]);

    await eliminarDocumentoBiblioteca(slug);
    expect(await listarSeccionesBiblioteca()).toEqual([]);
  });
});

describe("versiones de los textos para el buscador", () => {
  it("lista solo los que tienen texto y cambia la versión al extraerlo de otro archivo", async () => {
    const doc = await insertar(`version-${crypto.randomUUID()}`);
    const version = async () => (await listarVersionesTexto()).find((v) => v.id === doc.id)?.version;
    expect(await version()).toBeUndefined();

    await guardarTexto(doc.id, { estado: "texto", versionExtraccion: 3, paginas: 1, texto: "uno", tokens: 1, sha256: "a" });
    const primera = await version();
    expect(primera).toBeDefined();
    await guardarTexto(doc.id, { estado: "texto", versionExtraccion: 3, paginas: 1, texto: "dos", tokens: 1, sha256: "b" });
    expect(await version()).not.toBe(primera);
  });
});
