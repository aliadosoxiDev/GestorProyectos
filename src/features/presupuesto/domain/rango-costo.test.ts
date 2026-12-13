import { describe, expect, it } from "vitest";
import { leerNumero, leerRangoCosto } from "./rango-costo";

describe("leerNumero", () => {
  it.each([
    ["1.200", 1200],
    ["1,200", 1200],
    ["1.500.000.000", 1_500_000_000],
    ["2,5", 2.5],
    ["1.5", 1.5],
    ["10.436.639.169,28", 10_436_639_169.28],
    ["800", 800],
  ])("%s es %d", (texto, valor) => {
    expect(leerNumero(texto)).toBe(valor);
  });
});

describe("leerRangoCosto", () => {
  it.each([
    ["Entre $1.200 y $1.800 millones", 1.2e9, 1.8e9],
    ["$800 millones a $1.200 millones", 8e8, 1.2e9],
    ["COP 1.500.000.000 a 2.000.000.000", 1.5e9, 2e9],
    ["2,5 a 3 mil millones de pesos", 2.5e9, 3e9],
    ["$2 mil millones a $3 mil millones", 2e9, 3e9],
    ["Alrededor de 5.000 millones (precios de 2026)", 5e9, 5e9],
    ["1.200 MM a 1.500 MM", 1.2e9, 1.5e9],
  ])("%s", (texto, min, max) => {
    expect(leerRangoCosto(texto)).toEqual({ min, max });
  });

  it("no inventa un rango sin cifras ni con porcentajes solos", () => {
    expect(leerRangoCosto(null)).toBeNull();
    expect(leerRangoCosto("Sin base para estimarlo")).toBeNull();
    expect(leerRangoCosto("10 % más que un proyecto similar")).toBeNull();
  });
});
