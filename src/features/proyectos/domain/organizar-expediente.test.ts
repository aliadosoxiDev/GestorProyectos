import { expect, it } from "vitest";
import { categoriaDocumento, normalizarNombre, soportePrioritario } from "./organizar-expediente";

it("agrupa por el nombre sin depender de mayúsculas, tildes o separadores", () => {
  expect(normalizarNombre("F - APÍA.docx")).toContain("apia");
  expect(categoriaDocumento("ENCUESTA DIAGNÓSTICA_F - APÍA.docx")).toBe("Diagnósticos y encuestas");
  expect(soportePrioritario("01_DOCUMENTO-TÉCNICO.pdf")).toBe(true);
  expect(soportePrioritario("PRESUPUESTO_2026.xlsx")).toBe(true);
  expect(soportePrioritario("anexo.docx")).toBe(false);
});
