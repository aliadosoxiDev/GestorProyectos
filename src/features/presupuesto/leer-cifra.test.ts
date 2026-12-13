import { describe, expect, it } from "vitest";
import { leerCifra } from "./leer-cifra";

describe("leerCifra", () => {
  it("lee cifras como se escriben en Colombia", () => {
    expect(leerCifra("$ 1.250.000")).toBe(1_250_000);
    expect(leerCifra("1250000")).toBe(1_250_000);
    expect(leerCifra("2,125")).toBe(2.125);
    expect(leerCifra("1.250,5")).toBe(1250.5);
    expect(leerCifra("8 %")).toBe(8);
    expect(leerCifra("2.5")).toBe(2.5);
    expect(leerCifra("1.250")).toBe(1250);
  });

  it("vacío es null y lo que no es un número es undefined", () => {
    expect(leerCifra("  ")).toBeNull();
    expect(leerCifra("-5")).toBeUndefined();
    expect(leerCifra("abc")).toBeUndefined();
    expect(leerCifra("1,2,3")).toBeUndefined();
  });
});
