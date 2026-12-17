import { describe, expect, it, vi } from "vitest";
import { documentoPorNombre } from "./expediente";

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
