import { describe, expect, it } from "vitest";
import { repartirAncho } from "./reparto-tablero";

describe("repartirAncho", () => {
  it("con todas las columnas ocupadas reparte por igual", () => {
    expect(repartirAncho([7, 4, 4], 6, 4)).toEqual([1, 1, 1, 1]);
  });

  it("las vacías ceden su ancho y la que más tiene lleva doble", () => {
    expect(repartirAncho([5, 0, 1], 0, 3)).toEqual([2, "encabezado", 1, "encabezado"]);
    expect(repartirAncho([1, 0, 6], 2, 4)).toEqual([1, "encabezado", 2, 1]);
  });

  it("no da doble si las tarjetas quedarían angostas o si hay pocas", () => {
    expect(repartirAncho([5, 0, 1], 2, 3)).toEqual([1, "encabezado", 1, 1]);
    expect(repartirAncho([2, 0, 1], 0, 4)).toEqual([1, "encabezado", 1, "encabezado"]);
  });
});
