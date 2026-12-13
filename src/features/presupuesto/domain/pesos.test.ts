import { describe, expect, it } from "vitest";
import { pesosEnLetras } from "./pesos";

describe("pesosEnLetras", () => {
  it.each([
    [0, "cero pesos"],
    [1, "un peso"],
    [21, "veintiún pesos"],
    [100, "cien pesos"],
    [101, "ciento un pesos"],
    [1_000, "mil pesos"],
    [21_000, "veintiún mil pesos"],
    [101_500, "ciento un mil quinientos pesos"],
    [1_000_000, "un millón de pesos"],
    [1_250_000, "un millón doscientos cincuenta mil pesos"],
    [2_000_000, "dos millones de pesos"],
    [31_000_000, "treinta y un millones de pesos"],
    [1_000_000_000, "mil millones de pesos"],
    [1_001_000_000, "mil un millones de pesos"],
    [4_386_955_877, "cuatro mil trescientos ochenta y seis millones novecientos cincuenta y cinco mil ochocientos setenta y siete pesos"],
    [999_999_999_999, "novecientos noventa y nueve mil novecientos noventa y nueve millones novecientos noventa y nueve mil novecientos noventa y nueve pesos"],
  ])("%d es %s", (valor, letras) => {
    expect(pesosEnLetras(valor)).toBe(letras);
  });

  it("redondea los centavos y no escribe lo que no sabe", () => {
    expect(pesosEnLetras(1_999.6)).toBe("dos mil pesos");
    expect(() => pesosEnLetras(1e12)).toThrow(RangeError);
    expect(() => pesosEnLetras(-5)).toThrow(RangeError);
  });
});
