import { describe, expect, it, vi } from "vitest";
import { VERSION_INDICE } from "@/lib/ai/recuperacion";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";
import { documentoPorNombre, expedienteBuscable } from "./leer-documento-expediente";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/features/expediente/data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn(async () => []) }));
vi.mock("@/features/expediente/data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn(async () => null) }));
vi.mock("@/features/expediente/server/indexar-texto", () => ({ indexarVersion: vi.fn(async () => 3) }));

const documentos = ["ENCUESTA DIAGNÓSTICA_F - APÍA.docx", "ENCUESTA DIAGNÓSTICA_F - LA CELIA.docx", "Presupuesto.xlsx"].map((nombre) => ({ nombre }));

describe("documento por nombre", () => {
  it("acepta el nombre sin tildes, sin mayúsculas o sin extensión", () => {
    expect(documentoPorNombre(documentos, "encuesta diagnostica_f - apia.docx")).toEqual({ doc: documentos[0] });
    expect(documentoPorNombre(documentos, "ENCUESTA DIAGNÓSTICA_F - LA CELIA")).toEqual({ doc: documentos[1] });
    expect(documentoPorNombre(documentos, "presupuesto")).toEqual({ doc: documentos[2] });
  });

  it("no abre el primero cuando una parte coincide con varios", () => {
    expect(documentoPorNombre(documentos, "ENCUESTA DIAGNÓSTICA")).toEqual({ candidatos: [documentos[0].nombre, documentos[1].nombre] });
    expect(documentoPorNombre(documentos, "Cronograma")).toEqual({ candidatos: [] });
  });
});

describe("expediente buscable", () => {
  const base = { origen: "manual", createdAt: new Date(), versionId: "v", numero: 1, versionCreadaEn: new Date(), storagePath: "", mimeType: "", tamanoBytes: 0, sha256: null, referencia: null } as const;
  // Los metadatos del texto, sin el texto: lo que carga el turno.
  const texto = (version: number, contenido: string | null) => ({ version, estado: "texto" as const, paginas: 1, caracteres: contenido?.length ?? null, huella: contenido && "h" });

  it("separa lo que se puede buscar de lo que no tiene texto vigente", () => {
    const { buscables, sinTexto } = expedienteBuscable([
      { ...base, id: "1", nombre: "Presupuesto.xlsx", texto: texto(VERSION_EXTRACCION, "Valor total") },
      { ...base, id: "2", nombre: "Pendiente.pdf", texto: null },
      { ...base, id: "3", nombre: "Antiguo.pdf", texto: texto(VERSION_EXTRACCION - 1, "texto viejo") },
      { ...base, id: "4", nombre: "Escaneo.pdf", texto: { ...texto(VERSION_EXTRACCION, null), estado: "no_legible" } },
    ]);
    expect(buscables).toEqual([{ versionId: "v", documento: "1", titulo: "Presupuesto.xlsx", huella: "h", caracteres: 11 }]);
    expect(sinTexto).toEqual(["Pendiente.pdf", "Antiguo.pdf", "Escaneo.pdf"]);
  });

  it("busca en Postgres solo si todos los textos están indexados con el índice vigente", () => {
    const indexado = (id: string, indice: number | null) => ({
      ...base, id, versionId: `v${id}`, nombre: `${id}.pdf`, texto: { ...texto(VERSION_EXTRACCION, "Valor total"), huella: `h${id}`, indice },
    });
    expect(expedienteBuscable([indexado("1", VERSION_INDICE), { ...base, id: "2", nombre: "Pendiente.pdf", texto: null }]).indexadas).toEqual([
      { versionId: "v1", documento: "1", titulo: "1.pdf", huella: "h1" },
    ]);
    expect(expedienteBuscable([indexado("1", VERSION_INDICE), indexado("2", null)]).indexadas).toBeUndefined();
    expect(expedienteBuscable([indexado("1", VERSION_INDICE), indexado("2", VERSION_INDICE - 1)]).indexadas).toBeUndefined();
    expect(expedienteBuscable([]).indexadas).toBeUndefined();
  });

  describe("completar el índice", () => {
    const indexado = (id: string, indice: number | null) => ({
      ...base, id, versionId: `v${id}`, nombre: `${id}.pdf`, texto: { ...texto(VERSION_EXTRACCION, "Valor total"), huella: `h${id}`, indice },
    });

    it("indexa una vez lo que falta y da todas las versiones en el orden del expediente", async () => {
      vi.mocked(indexarVersion).mockClear();
      const expediente = expedienteBuscable([indexado("1", null), indexado("2", VERSION_INDICE), indexado("3", VERSION_INDICE - 1)]);
      expect(expediente.indexadas).toBeUndefined();
      const [primera, segunda] = await Promise.all([expediente.completarIndice!(), expediente.completarIndice!()]);
      expect(primera?.map((v) => v.versionId)).toEqual(["v1", "v2", "v3"]);
      expect(segunda).toBe(primera);
      expect(vi.mocked(indexarVersion).mock.calls).toEqual([["v1"], ["v3"]]);
    });

    it("da null si un texto cambió o indexar falla, y la búsqueda sigue en memoria", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.mocked(indexarVersion).mockResolvedValueOnce(null);
      expect(await expedienteBuscable([indexado("1", null)]).completarIndice!()).toBeNull();
      vi.mocked(indexarVersion).mockRejectedValueOnce(new Error("sin conexión"));
      expect(await expedienteBuscable([indexado("1", null)]).completarIndice!()).toBeNull();
    });

    it("no indexa con los textos precargados ni si todo está indexado", () => {
      expect(expedienteBuscable([indexado("1", null)], new Map([["v1", "Valor total"]])).completarIndice).toBeUndefined();
      expect(expedienteBuscable([indexado("1", VERSION_INDICE)]).completarIndice).toBeUndefined();
    });
  });
});
