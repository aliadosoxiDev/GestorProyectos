import { describe, expect, it } from "vitest";
import { publicacionesSinVer } from "./domain/publicaciones";
import { NOVEDADES } from "./novedades";

const numeros = (ultima: number | null) => publicacionesSinVer(NOVEDADES, ultima).map((p) => p.numero);

describe("novedades", () => {
  it("van de la más reciente a la más antigua, con números consecutivos desde 1", () => {
    expect(NOVEDADES.map((p) => p.numero)).toEqual(NOVEDADES.map((_, i) => NOVEDADES.length - i));
    const fechas = NOVEDADES.map((p) => p.fecha);
    expect(fechas).toEqual([...fechas].sort().reverse());
  });

  it("cada publicación trae una fecha válida y al menos un cambio", () => {
    for (const p of NOVEDADES) {
      expect(new Date(p.fecha).toISOString().slice(0, 10)).toBe(p.fecha);
      expect(p.cambios.length).toBeGreaterThan(0);
    }
  });

  it("muestra solo lo que la persona no ha visto", () => {
    const ultima = NOVEDADES[0].numero;
    expect(numeros(ultima)).toEqual([]);
    expect(numeros(ultima - 1)).toEqual([ultima]);
    expect(numeros(0)).toHaveLength(NOVEDADES.length);
  });

  it("a quien entra por primera vez le muestra solo la última", () => {
    expect(numeros(null)).toEqual([NOVEDADES[0].numero]);
  });
});
