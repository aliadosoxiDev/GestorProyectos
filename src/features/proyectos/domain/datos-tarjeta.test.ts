import { describe, expect, it } from "vitest";
import { datosDeTarjeta, MAX_DATOS } from "./datos-tarjeta";
import { ESTADOS } from "./estados";

const TODO = { lugar: true, hugo: true, plazo: true, requisitos: true, documentos: true, codigo: true, actualizado: true };

describe("datosDeTarjeta", () => {
  it("ninguna etapa pasa del máximo ni se queda sin datos", () => {
    for (const estado of ESTADOS) {
      const datos = datosDeTarjeta(estado, TODO);
      expect(datos.length).toBeGreaterThan(0);
      expect(datos.length).toBeLessThanOrEqual(MAX_DATOS);
    }
  });

  it("si Hugo trabaja se ve en cualquier etapa: el filtro no muestra tarjetas sin esa señal", () => {
    for (const estado of ESTADOS) expect(datosDeTarjeta(estado, TODO)).toContain("hugo");
  });

  it("radicado muestra el plazo y nunca los requisitos, que ya se cumplieron", () => {
    expect(datosDeTarjeta("radicado", { ...TODO, hugo: false })).toEqual(["lugar", "plazo", "codigo"]);
  });

  it("lo que falta cede su lugar al siguiente", () => {
    expect(datosDeTarjeta("expediente", { ...TODO, hugo: false, requisitos: false })).toEqual(["lugar", "codigo", "documentos"]);
  });
});
