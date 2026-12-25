import { describe, expect, it } from "vitest";
import { textoRangoCosto } from "./rango-costo";

describe("textoRangoCosto", () => {
  it("pone pesos y puntos a las cantidades sin separadores", () => {
    expect(textoRangoCosto("2007429998 - 2809864392")).toBe("$2.007.429.998 a $2.809.864.392");
    expect(textoRangoCosto("COP $1500000000")).toBe("COP $1.500.000.000");
  });

  it("deja igual lo que ya se lee bien", () => {
    for (const rango of ["$5.000 a $8.000 millones", "Entre $1.200 y $1.800 millones, precios de 2026", "$15.191.116.000", "Por determinar en estructuración"]) {
      expect(textoRangoCosto(rango)).toBe(rango);
    }
  });
});
