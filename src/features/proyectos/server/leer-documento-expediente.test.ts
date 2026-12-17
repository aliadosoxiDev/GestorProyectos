import { describe, expect, it, vi } from "vitest";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { documentoPorNombre, expedienteBuscable } from "./leer-documento-expediente";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));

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
  const base = { origen: "manual", createdAt: new Date(), versionId: "v", numero: 1, versionCreadaEn: new Date(), storagePath: "", mimeType: "", tamanoBytes: 0, sha256: null } as const;
  const texto = (version: number, contenido: string | null) => ({ version, estado: "texto" as const, paginas: 1, texto: contenido });

  it("separa lo que se puede buscar de lo que no tiene texto vigente", () => {
    const { textos, sinTexto } = expedienteBuscable([
      { ...base, id: "1", nombre: "Presupuesto.xlsx", texto: texto(VERSION_EXTRACCION, "Valor total") },
      { ...base, id: "2", nombre: "Pendiente.pdf", texto: null },
      { ...base, id: "3", nombre: "Antiguo.pdf", texto: texto(VERSION_EXTRACCION - 1, "texto viejo") },
      { ...base, id: "4", nombre: "Escaneo.pdf", texto: { ...texto(VERSION_EXTRACCION, null), estado: "no_legible" } },
    ]);
    expect(textos).toEqual([{ documento: "1", titulo: "Presupuesto.xlsx", version: null, texto: "Valor total" }]);
    expect(sinTexto).toEqual(["Pendiente.pdf", "Antiguo.pdf", "Escaneo.pdf"]);
  });
});
