import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FilaBiblioteca } from "../data/listar-documentos-biblioteca";

const m = vi.hoisted(() => ({
  listar: vi.fn(),
  secciones: vi.fn(),
  obtener: vi.fn(),
  texto: vi.fn(),
  textos: vi.fn(),
  textosSecciones: vi.fn(),
}));

vi.mock("../data/listar-documentos-biblioteca", () => ({ listarDocumentosBiblioteca: m.listar }));
vi.mock("../data/listar-secciones-biblioteca", () => ({ listarSeccionesBiblioteca: m.secciones }));
vi.mock("../data/obtener-documento-subido-por-slug", () => ({ obtenerDocumentoSubidoPorSlug: m.obtener }));
vi.mock("../data/obtener-texto-biblioteca", () => ({ obtenerTextoBiblioteca: m.texto }));
vi.mock("../data/obtener-textos-biblioteca", () => ({ obtenerTextosBiblioteca: m.textos }));
vi.mock("../data/obtener-textos-secciones", () => ({ obtenerTextosSecciones: m.textosSecciones }));

const { buscarDocumento, leerTexto, leerTextos, obtenerIndice, obtenerIndiceCompleto, referenciasPorHuella } = await import("./indice");
const { indiceParaPrompt, resolverPieza } = await import("./consulta-referencia");
const { seleccionarReferencia } = await import("./referencia");

function fila(datos: Partial<FilaBiblioteca> = {}): FilaBiblioteca {
  return {
    id: "6f0e3c2d-1a00-4d7b-9a51-2b1c1f0e8a4d",
    slug: "concepto-tributario-oxi-r",
    titulo: "Concepto tributario OXI-R",
    descripcion: "Anticipo del impuesto y autorretención en OXI-R.",
    categoria: "conceptos",
    version: "dic. 2026",
    bpin: null,
    proyecto: null,
    ubicacionPendiente: false,
    modalidades: null,
    opciones: null,
    fases: null,
    archivo: "concepto.pdf",
    storagePath: "referencia/app/x-concepto.pdf",
    mimeType: "application/pdf",
    tamanoBytes: 1_000,
    estado: "texto",
    versionExtraccion: 2,
    paginas: 3,
    tokens: 1_200,
    sha256: "abc",
    usos: null,
    fuenteExterna: null,
    origenUrl: null,
    origenEntidadId: null,
    origenEtag: null,
    origenLastModified: null,
    sincronizadoEn: null,
    verificadoEn: null,
    retiradoDeFuente: false,
    subidoPor: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...datos,
  };
}

const ANEXO = "8a1f0c3d-0000-4d7b-9a51-2b1c1f0e8a4d";
const seccion = (seccion: string, titulo: string) => ({ documentoId: ANEXO, seccion, titulo, paginaDesde: 3, paginaHasta: 15, tokens: 5_000 });

beforeEach(() => {
  vi.clearAllMocks();
  m.secciones.mockResolvedValue([]);
});

describe("índice de la biblioteca", () => {
  it("arma el índice con los que tienen texto; los subidos sin decir quién los lee son solo de Hugo", async () => {
    m.listar.mockResolvedValue([fila(), fila({ slug: "leyendo", estado: null }), fila({ slug: "escaneado", estado: "sin_texto" })]);

    const { documentos } = await obtenerIndice();

    expect(documentos).toHaveLength(1);
    expect(documentos[0]).toMatchObject({
      id: "concepto-tributario-oxi-r",
      tipo: "concepto",
      categoria: "conceptos",
      usos: ["chat"],
      ruta: "app/6f0e3c2d-1a00-4d7b-9a51-2b1c1f0e8a4d",
      subido: {
        storagePath: "referencia/app/x-concepto.pdf",
        mimeType: "application/pdf",
        estado: "texto",
        ubicacionPendiente: false,
      },
    });
    expect(documentos[0]).not.toHaveProperty("modalidades");
  });

  it("los agentes reciben lo que los nombra en sus usos", async () => {
    m.listar.mockResolvedValue([fila({ slug: "manual-operativo-oxi-r", categoria: "normativa", usos: ["evaluador", "formulador", "chat", "ideador"] })]);

    const indice = await obtenerIndice();
    const s = seleccionarReferencia(indice, { uso: "evaluador", modalidad: "oxi_reconstruccion", opcion: null, fase: null, linea: null, maxTokens: 100_000 });

    expect(s.piezas.map((p) => [p.id, p.sha256])).toEqual([["manual-operativo-oxi-r", "abc"]]);
  });

  it("el Anexo 1 se lee por secciones, nunca entero", async () => {
    m.listar.mockResolvedValue([fila({ id: ANEXO, slug: "anexo-1-requisitos-viabilidad", categoria: "normativa", usos: ["evaluador", "chat"] })]);
    m.secciones.mockResolvedValue([seccion("00-portada-y-contenido", "Portada"), seccion("01-agua-potable", "1. LÍNEA DE INVERSIÓN EN AGUA POTABLE")]);

    const [anexo] = (await obtenerIndice()).documentos;

    expect(anexo.ruta).toBeUndefined();
    expect(anexo.secciones?.map((s) => [s.id, s.ruta, s.paginas])).toEqual([
      ["00-portada-y-contenido", `app/${ANEXO}/00-portada-y-contenido`, [3, 15]],
      ["01-agua-potable", `app/${ANEXO}/01-agua-potable`, [3, 15]],
    ]);
    const s = seleccionarReferencia({ documentos: [anexo] }, { uso: "evaluador", modalidad: null, opcion: null, fase: null, linea: "agua_saneamiento", maxTokens: 100_000 });
    expect(s.piezas.map((p) => p.id)).toEqual(["anexo-1-requisitos-viabilidad/01-agua-potable"]);
  });

  it("avisa a Hugo cuando la ART ya no publica un documento", async () => {
    m.listar.mockResolvedValue([fila({ fuenteExterna: "art-oxi-r", retiradoDeFuente: true })]);

    const [doc] = (await obtenerIndice()).documentos;

    expect(doc.sincronizacion).toMatchObject({ fuente: "art-oxi-r", retirado: true });
    // La descripción queda como está: el formulario de la pantalla la edita.
    expect(doc.descripcion).toBe(fila().descripcion);
    const texto = indiceParaPrompt({ documentos: [doc] }, { uso: "chat", modalidad: null, catalogo: null, linea: null });
    expect(texto).toContain("La ART ya no lo publica en su página: puede no estar vigente.");
  });

  it("reconoce por huella solo los documentos de referencia, no los subidos para Hugo", async () => {
    m.listar.mockResolvedValue([
      fila({ slug: "propio", sha256: "h-propio" }),
      fila({ slug: "lista", sha256: "h-lista", usos: ["evaluador", "chat"] }),
      fila({ slug: "anexo-art", sha256: "h-art", fuenteExterna: "art-oxi-tradicional" }),
    ]);

    const huellas = await referenciasPorHuella();

    expect([...huellas.keys()].sort()).toEqual(["h-art", "h-lista"]);
  });
});

describe("índice de la biblioteca (pantalla y lectura)", () => {
  it("la pantalla ve también los que no tienen texto, sin ruta para leer", async () => {
    m.listar.mockResolvedValue([fila({ slug: "leyendo", estado: null })]);

    const subido = (await obtenerIndiceCompleto()).documentos.at(-1)!;

    expect(subido.id).toBe("leyendo");
    expect(subido.ruta).toBeUndefined();
  });

  it("un archivo que lleva más de diez minutos sin avanzar se muestra dañado, no leyendo", async () => {
    const hace = (min: number) => new Date(Date.now() - min * 60 * 1000);
    m.listar.mockResolvedValue([
      fila({ slug: "reciente", estado: null, createdAt: hace(2), updatedAt: hace(2) }),
      // Subido hace rato, pero el texto se guardó hace poco: Hugo lo está clasificando.
      fila({ slug: "clasificando", estado: null, createdAt: hace(15), updatedAt: hace(3) }),
      fila({ slug: "atascado", estado: null, createdAt: hace(11), updatedAt: hace(11) }),
    ]);

    const estados = (await obtenerIndiceCompleto()).documentos.slice(-3).map((d) => [d.id, d.subido?.estado]);

    expect(estados).toEqual([
      ["reciente", null],
      ["clasificando", null],
      ["atascado", "danado"],
    ]);
  });

  it("Hugo lo ve en el índice y lo puede leer según la modalidad del proyecto", async () => {
    m.listar.mockResolvedValue([fila({ modalidades: ["oxi_tradicional"] })]);
    const indice = await obtenerIndice();
    const opciones = { uso: "chat" as const, id: "concepto-tributario-oxi-r" };

    expect(resolverPieza(indice, { ...opciones, modalidad: "oxi_tradicional" })).not.toBeNull();
    expect(resolverPieza(indice, { ...opciones, modalidad: "oxi_reconstruccion" })).toBeNull();
    const texto = indiceParaPrompt(indice, { uso: "chat", modalidad: null, catalogo: null, linea: null });
    expect(texto).toContain("Conceptos y notas de Aliados Oxi");
    expect(texto).toContain("- concepto-tributario-oxi-r: Concepto tributario OXI-R, versión dic. 2026.");
  });

  it("lee el texto de la base para los subidos y avisa si ya no está", async () => {
    m.texto.mockResolvedValueOnce("La autorretención...").mockResolvedValueOnce(null);

    expect(await leerTexto("app/6f0e3c2d")).toBe("La autorretención...");
    expect(m.texto).toHaveBeenCalledWith("6f0e3c2d");
    await expect(leerTexto("app/6f0e3c2d")).rejects.toThrow("ya no tiene texto");
  });

  it("lee varios textos con dos consultas, una para documentos y otra para secciones, y salta los que ya no están", async () => {
    m.textos.mockResolvedValueOnce(new Map([["a1", "Proyecto ejecutado en Mocoa"]]));
    m.textosSecciones.mockResolvedValueOnce(new Map([[`${ANEXO}/04-educacion`, "Infraestructura educativa"]]));

    const textos = await leerTextos(["app/a1", "app/b2", `app/${ANEXO}/04-educacion`]);

    expect(m.textos).toHaveBeenCalledTimes(1);
    expect(m.textos).toHaveBeenCalledWith(["a1", "b2"]);
    expect(m.textosSecciones).toHaveBeenCalledWith([{ documentoId: ANEXO, seccion: "04-educacion" }]);
    expect(textos.get("app/a1")).toBe("Proyecto ejecutado en Mocoa");
    expect(textos.get(`app/${ANEXO}/04-educacion`)).toBe("Infraestructura educativa");
    expect(textos.has("app/b2")).toBe(false);
  });

  it("busca un documento por su id en la base", async () => {
    m.obtener.mockResolvedValueOnce(fila({ slug: "manual-operativo-oxi-r", titulo: "Manual Operativo actualizado", categoria: "normativa", fuenteExterna: "art-oxi-r" }));
    expect((await buscarDocumento("manual-operativo-oxi-r"))?.titulo).toBe("Manual Operativo actualizado");

    m.obtener.mockResolvedValueOnce(null);
    expect(await buscarDocumento("no-existe")).toBeNull();
  });
});
