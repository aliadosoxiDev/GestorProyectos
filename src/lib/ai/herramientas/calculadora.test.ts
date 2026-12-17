import { describe, expect, it } from "vitest";
import { evaluar, resolverCuentas } from "./calculadora";

describe("evaluar", () => {
  it("respeta precedencia, paréntesis, potencias y porcentajes", () => {
    expect(evaluar("2 + 3 * 4")).toBe(14);
    expect(evaluar("(2 + 3) * 4")).toBe(20);
    expect(evaluar("2 ^ 3 ^ 2")).toBe(512);
    expect(evaluar("92019072866 * 30%")).toBeCloseTo(27605721859.8, 1);
    expect(evaluar("-(5 - 8)")).toBe(3);
    expect(evaluar("(1 + 1)%")).toBe(0.02);
  });

  it("rechaza lo que no es aritmética sin ejecutarlo", () => {
    expect(() => evaluar("process.exit(1)")).toThrow();
    expect(() => evaluar("5.150.750.279")).toThrow("Sobra");
    expect(() => evaluar("1,5 * 2")).toThrow("Sobra");
    expect(() => evaluar("1 / 0")).toThrow("División por cero");
    expect(() => evaluar("(1 + 2")).toThrow("paréntesis");
    expect(() => evaluar("  ")).toThrow("vacía");
  });
});

describe("resolverCuentas", () => {
  it("encadena resultados por etiqueta, con espacios en el nombre", () => {
    const r = resolverCuentas([
      { etiqueta: "costo total", expresion: "1250000000 + 340000000" },
      { etiqueta: "costo por estudiante", expresion: "{costo total} / 340" },
      { etiqueta: "imprevistos", expresion: "{ costo total } * 5%" },
    ]);
    expect(r.map((x) => ("resultado" in x ? x.resultado : null))).toEqual([1590000000, 4676470.59, 79500000]);
    expect(r[0]).toMatchObject({ legible: "1.590.000.000" });
  });

  it("una cuenta mala deja su error y no tumba las demás", () => {
    const r = resolverCuentas([
      { etiqueta: "mala", expresion: "{no existe} + 1" },
      { etiqueta: "buena", expresion: "1 + 1" },
    ]);
    expect(r[0]).toMatchObject({ error: expect.stringContaining("{no existe}") });
    expect(r[1]).toMatchObject({ resultado: 2 });
  });
});
