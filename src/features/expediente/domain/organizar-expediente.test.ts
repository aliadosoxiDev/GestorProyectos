import { expect, it } from "vitest";
import { agruparExpediente, categoriaDocumento, normalizarNombre, soportePrioritario } from "./organizar-expediente";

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

it("agrupa por la ficha de Hugo o el nombre y separa lo que nadie ha clasificado", () => {
  const grupos = agruparExpediente([
    { nombre: "D0850.pdf" },
    { nombre: "D0307.pdf", ficha: { categoria: "Otros" } },
    { nombre: "D0313.pdf", ficha: { categoria: "Documentos técnicos" } },
    { nombre: "Presupuesto.xlsx", ficha: null },
  ]);
  expect(grupos.map((g) => [g.categoria, g.documentos.map((d) => d.nombre)])).toEqual([
    ["Documentos técnicos", ["D0313.pdf"]],
    ["Presupuestos y cronogramas", ["Presupuesto.xlsx"]],
    ["Otros", ["D0307.pdf"]],
    ["Sin clasificar", ["D0850.pdf"]],
  ]);
});
