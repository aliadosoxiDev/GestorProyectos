import { expect, it, vi } from "vitest";
import { avisosDelCruce } from "./planificar-certificados";

vi.mock("@/lib/storage", () => ({}));
vi.mock("../data/codigos-en-pdf", () => ({}));
vi.mock("../data/guardar-plan-certificados", () => ({}));
vi.mock("./agente-planificador", () => ({}));
vi.mock("./anexo-excel", () => ({}));

it("distingue no haber podido buscar otra financiación de no haberla encontrado", () => {
  expect(avisosDelCruce({ sinClave: true }, [], "los predios")[0]).toMatch(/^No se pudo comprobar.*los predios/);
  expect(avisosDelCruce({ fallo: true }, [], "las sedes")[0]).toContain("no se comprobó");
  expect(avisosDelCruce({}, [], "las sedes")[0]).toContain("no prueba que no la haya");
  const fuente = { titulo: "Otra obra", clase: "financiacion" as const, documento: "a.xlsx", hoja: null, claveAnexo: ["Código"], clave: ["COD"], columna: "OBRA" };
  const hecho = { fuente, por: "codigo" as const, unidad: { uno: "predio", varios: "predios", femenino: false }, activos: 5, sinFila: 1, dudosos: 1 };
  expect(avisosDelCruce({}, [hecho], "los predios")).toEqual([]);
  expect(avisosDelCruce({}, [{ ...hecho, por: "nombre" }], "los predios")[0]).toContain("2 de 5 predios no se pudieron ubicar");
});
