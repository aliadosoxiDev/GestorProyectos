import { expect, it } from "vitest";
import { categoriaDocumento, normalizarNombre, soportePrioritario } from "./organizar-expediente";

it("agrupa por el nombre sin depender de mayúsculas, tildes o separadores", () => {
  expect(normalizarNombre("F - APÍA.docx")).toContain("apia");
  expect(categoriaDocumento("ENCUESTA DIAGNÓSTICA_F - APÍA.docx")).toBe("Diagnósticos y encuestas");
  expect(soportePrioritario("01_DOCUMENTO-TÉCNICO.pdf")).toBe(true);
  expect(soportePrioritario("PRESUPUESTO_2026.xlsx")).toBe(true);
  expect(soportePrioritario("anexo.docx")).toBe(false);
  expect(categoriaDocumento("232.amp-conectividad4g_v8_Generada_2_Diciembre.xlsb")).toBe("Cotizaciones y precios");
  expect(soportePrioritario("232.amp-conectividad4g_v8_Generada_2_Diciembre.xlsb")).toBe(true);
  expect(soportePrioritario("informe.pdf", "Cotizaciones y precios")).toBe(true);
});
