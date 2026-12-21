import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extraerTexto } from "@/lib/documentos/extraer-texto";
import { subirArchivo } from "@/lib/storage";
import { guardarDocumentoSincronizado } from "../data/guardar-documento-sincronizado";
import { seccionesDe } from "./secciones";
import { descargarYGuardarDocumento, type AnexoPorDescargar } from "./sincronizar-art";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/ai/partes-documento", () => ({ estimarTokens: (t: string) => Math.ceil(t.length / 3) }));
vi.mock("@/lib/documentos/extraer-texto", () => ({
  extraerTexto: vi.fn(),
  huellaArchivo: () => "2".repeat(64),
  VERSION_EXTRACCION: 3,
}));
vi.mock("@/lib/storage", () => ({
  subirArchivo: vi.fn(async () => {}),
  eliminarArchivos: vi.fn(async () => {}),
  esRutaExterna: (ruta: string) => ruta.startsWith("externo/"),
  rutaBibliotecaSincronizada: (slug: string) => `referencia/app/art/${slug}-nuevo.pdf`,
  rutaExternaBiblioteca: (slug: string) => `externo/${slug}`,
}));
vi.mock("../data/guardar-documento-sincronizado", () => ({ guardarDocumentoSincronizado: vi.fn() }));
vi.mock("../data/listar-documentos-fuente", () => ({ listarDocumentosFuente: vi.fn() }));
vi.mock("../data/marcar-documentos-verificados", () => ({ marcarDocumentosVerificados: vi.fn() }));
vi.mock("./secciones", () => ({ seccionesDe: vi.fn(() => []) }));

const SECCION = { id: "01-agua", titulo: "1. AGUA", paginas: [3, 14] as [number, number], tokens: 10, texto: "Agua" };

function anexo(slug: string, existente: boolean): AnexoPorDescargar {
  return {
    enlace: { url: `https://art.example/${slug}.pdf`, titulo: slug, archivo: `${slug}.pdf`, entidadId: null, esAnexo: true },
    clasificacion: {
      slug,
      titulo: slug,
      descripcion: "Anexo de la ART.",
      categoria: "normativa",
      version: null,
      modalidades: ["oxi_tradicional"],
      opciones: null,
      fases: null,
      usos: ["evaluador", "chat"],
    },
    etag: null,
    lastModified: null,
    existenteId: existente ? "doc-1" : null,
    sha256Anterior: existente ? "1".repeat(64) : null,
    estadoAnterior: existente ? "texto" : null,
  };
}

describe("descargar y guardar un anexo de la ART", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "application/pdf" } })));
    vi.mocked(guardarDocumentoSincronizado).mockResolvedValue({ conflicto: false, id: "doc-1", slug: "x", nuevo: false, storagePathAnterior: null });
    vi.mocked(seccionesDe).mockReturnValue([]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("guarda el texto y las secciones de la versión nueva en el mismo guardado que el binario", async () => {
    vi.mocked(extraerTexto).mockResolvedValue({ estado: "texto", paginas: 271, texto: "Requisitos" });
    vi.mocked(seccionesDe).mockReturnValue([SECCION]);

    await descargarYGuardarDocumento(anexo("anexo-1-requisitos-viabilidad", true), "art-oxi-tradicional");

    expect(guardarDocumentoSincronizado).toHaveBeenCalledWith(
      expect.objectContaining({
        sha256: "2".repeat(64),
        storagePath: "referencia/app/art/anexo-1-requisitos-viabilidad-nuevo.pdf",
        extraccion: { estado: "texto", versionExtraccion: 3, paginas: 271, texto: "Requisitos", tokens: 4, secciones: [SECCION] },
      }),
    );
  });

  it("si la versión nueva no se puede leer, falla sin subir ni guardar nada y la anterior sigue en uso", async () => {
    vi.mocked(extraerTexto).mockResolvedValue({ estado: "sin_texto", paginas: 12, texto: null });

    await expect(descargarYGuardarDocumento(anexo("anexo-8-matriz-riesgos", true), "art-oxi-tradicional")).rejects.toThrow(
      "no se pudo leer (sin_texto): se mantiene la anterior",
    );
    expect(subirArchivo).not.toHaveBeenCalled();
    expect(guardarDocumentoSincronizado).not.toHaveBeenCalled();
  });

  it("si el Anexo 1 nuevo no se puede partir por línea de inversión, se mantiene el anterior", async () => {
    vi.mocked(extraerTexto).mockResolvedValue({ estado: "texto", paginas: 271, texto: "Otro formato" });

    await expect(descargarYGuardarDocumento(anexo("anexo-1-requisitos-viabilidad", true), "art-oxi-tradicional")).rejects.toThrow(
      "no se pudo partir por línea de inversión",
    );
    expect(guardarDocumentoSincronizado).not.toHaveBeenCalled();
  });

  it("un anexo nuevo sin texto se guarda igual: no hay versión anterior que proteger", async () => {
    vi.mocked(extraerTexto).mockResolvedValue({ estado: "sin_texto", paginas: 1, texto: null });
    vi.mocked(guardarDocumentoSincronizado).mockResolvedValue({ conflicto: false, id: "doc-2", slug: "x", nuevo: true, storagePathAnterior: null });

    await expect(descargarYGuardarDocumento(anexo("anexo-24-oxi-guia-manifestacion-interes", false), "art-oxi-tradicional")).resolves.toMatchObject({
      resultado: "nuevo",
    });
    expect(guardarDocumentoSincronizado).toHaveBeenCalledWith(expect.objectContaining({ extraccion: expect.objectContaining({ estado: "sin_texto" }) }));
  });
});
