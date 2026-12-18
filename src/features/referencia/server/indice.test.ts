import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FilaBiblioteca } from "../data/listar-documentos-biblioteca";

const m = vi.hoisted(() => ({
  listar: vi.fn(),
  obtener: vi.fn(),
  texto: vi.fn(),
  textos: vi.fn(),
}));

vi.mock("../data/listar-documentos-biblioteca", () => ({ listarDocumentosBiblioteca: m.listar }));
vi.mock("../data/obtener-documento-subido-por-slug", () => ({ obtenerDocumentoSubidoPorSlug: m.obtener }));
vi.mock("../data/obtener-texto-biblioteca", () => ({ obtenerTextoBiblioteca: m.texto }));
vi.mock("../data/obtener-textos-biblioteca", () => ({ obtenerTextosBiblioteca: m.textos }));

const { buscarDocumento, leerTexto, leerTextos, obtenerIndice, obtenerIndiceCompleto, unirIndice } = await import("./indice");
const { INDICE } = await import("./referencia");
const { indiceParaPrompt, resolverPieza } = await import("./consulta-referencia");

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

beforeEach(() => vi.clearAllMocks());

describe("índice unido de la biblioteca", () => {
  it("suma los subidos con texto al índice del repositorio, solo para Hugo", async () => {
    m.listar.mockResolvedValue([fila(), fila({ slug: "leyendo", estado: null }), fila({ slug: "escaneado", estado: "sin_texto" })]);

    const { documentos } = await obtenerIndice();

    expect(documentos).toHaveLength(INDICE.documentos.length + 1);
    const subido = documentos.at(-1)!;
    expect(subido).toMatchObject({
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
    expect(subido).not.toHaveProperty("modalidades");
  });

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

  it("un slug que choca con un id del repositorio no tapa el documento original si fue subido a mano", () => {
    const repetido = INDICE.documentos[0].id;
    const { documentos } = unirIndice(INDICE, [fila({ slug: repetido })]);
    expect(documentos.filter((d) => d.id === repetido)).toHaveLength(1);
    expect(documentos).toHaveLength(INDICE.documentos.length);
  });

  it("un documento sincronizado de la ART reemplaza su copia estática del repositorio y hereda sus usos", () => {
    const estatico = INDICE.documentos.find((d) => d.id === "manual-operativo-oxi-r")!;
    const { documentos } = unirIndice(INDICE, [
      fila({
        slug: "manual-operativo-oxi-r",
        titulo: "Manual Operativo OXI-R v2",
        categoria: "normativa",
        fuenteExterna: "art-oxi-r",
        origenUrl: "https://www.renovacionterritorio.gov.co/sites/default/files/inline-files/manual-v2.pdf",
        sincronizadoEn: new Date("2026-12-17T11:00:00Z"),
        verificadoEn: new Date("2026-12-17T11:00:00Z"),
      }),
    ]);

    const coincidencias = documentos.filter((d) => d.id === "manual-operativo-oxi-r");
    expect(coincidencias).toHaveLength(1);
    expect(coincidencias[0]).toMatchObject({
      titulo: "Manual Operativo OXI-R v2",
      usos: estatico.usos,
      sincronizacion: { fuente: "art-oxi-r", retirado: false },
    });
  });

  it("Hugo lo ve en el índice y lo puede leer según la modalidad del proyecto", () => {
    const indice = unirIndice(INDICE, [fila({ modalidades: ["oxi_tradicional"] })]);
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

  it("lee varios textos con una sola consulta para los subidos y salta los que ya no están", async () => {
    const delRepositorio = INDICE.documentos.find((d) => d.ruta)!.ruta!;
    m.textos.mockResolvedValueOnce(new Map([["a1", "Proyecto ejecutado en Mocoa"]]));

    const textos = await leerTextos([delRepositorio, "app/a1", "app/b2"]);

    expect(m.textos).toHaveBeenCalledTimes(1);
    expect(m.textos).toHaveBeenCalledWith(["a1", "b2"]);
    expect(textos.get("app/a1")).toBe("Proyecto ejecutado en Mocoa");
    expect(textos.has("app/b2")).toBe(false);
    expect(textos.get(delRepositorio)?.length).toBeGreaterThan(0);
  });

  it("prefiere la versión sincronizada de la ART si existe, si no cae al repositorio o al subido manual", async () => {
    m.obtener.mockResolvedValueOnce(null);
    expect((await buscarDocumento(INDICE.documentos[0].id))?.id).toBe(INDICE.documentos[0].id);

    m.obtener.mockResolvedValueOnce(
      fila({
        slug: "manual-operativo-oxi-r",
        titulo: "Manual Operativo actualizado",
        categoria: "normativa",
        fuenteExterna: "art-oxi-r",
      }),
    );
    expect((await buscarDocumento("manual-operativo-oxi-r"))?.titulo).toBe("Manual Operativo actualizado");

    m.obtener.mockResolvedValueOnce(fila()).mockResolvedValueOnce(null);
    expect((await buscarDocumento("concepto-tributario-oxi-r"))?.subido?.storagePath).toBe("referencia/app/x-concepto.pdf");
    expect(await buscarDocumento("no-existe")).toBeNull();
  });
});
