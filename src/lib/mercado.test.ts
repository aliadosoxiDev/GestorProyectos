import { expect, it } from "vitest";
import { compararMercado, estadisticas } from "./mercado";

it("calcula cuartiles inclusivos y dispersión muestral sin alterar el orden", () => {
  const valores = [4, 1, 3, 2];
  const d = estadisticas(valores);
  expect(d).toMatchObject({ n: 4, mediana: 2.5, media: 2.5, q1: 1.75, q3: 3.25 });
  expect(d.desviacion).toBeCloseTo(Math.sqrt(5 / 3));
  expect(valores).toEqual([4, 1, 3, 2]);
});

it("marca extremos y conserva todas las observaciones", () => {
  const valores = [1, 100, 101, 100, 100, 101, 900];
  const salida = compararMercado({ referencias: valores.map((valor, i) => ({ fuente: String(i), valor })) });
  expect(salida.filas.map((f) => f.atipico)).toEqual(["bajo", null, null, null, null, null, "alto"]);
  expect(salida.resumen.n).toBe(7);
  expect(estadisticas([1, 2, 90]).limites).toBeNull();
});

it.each([
  ["IPC", 146.24, 161.91, "2026-11"],
  ["ICOCIV", 133.73, 145.44, "2026-10"],
  ["ICOCED", 125.02, 136.31, "2026-10"],
] as const)("actualiza con la serie total %s y conserva origen y corte", (serie, origen, indice, destino) => {
  const resultado = compararMercado({ serie, destino, referencias: [{ fuente: "Cotización", mes: "2025-01", valor: 100000 }] });
  expect(resultado.base?.indice).toBe(indice);
  expect(resultado.base?.url).toMatch(/^https:\/\/www\.dane\.gov\.co\//);
  expect(resultado.filas[0].comparable).toBeCloseTo(100000 * indice / origen, 2);
  expect(resultado.filas[0].valor).toBe(100000);
  expect(resultado.resumen.desviacion).toBeNull();
});

it("rechaza meses ausentes, estimaciones futuras, duplicados y valores inválidos", () => {
  const ref = { fuente: "Oferta", valor: 600 };
  expect(() => compararMercado({ serie: "IPC", referencias: [ref] })).toThrow();
  expect(() => compararMercado({ serie: "ICOCED", referencias: [{ ...ref, mes: "2010-01" }] })).toThrow();
  expect(() => compararMercado({ serie: "IPC", destino: "2099-02", referencias: [{ ...ref, mes: "2024-01" }] })).toThrow();
  expect(() => compararMercado({ referencias: [ref, ref] })).toThrow();
  expect(() => estadisticas([100, NaN])).toThrow();
});
