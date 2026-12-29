import { describe, expect, it } from "vitest";
import type { AccionMensajeFase } from "@/db/schema";
import { conCorrecciones } from "./propuestas";

const accion: AccionMensajeFase = {
  tipo: "idear",
  indicaciones: "Usa 278 sedes y 24 no habilitables.",
  cambios: [
    { dato: "Sedes con conectividad", antes: "306", despues: "278", fuente: null },
    { dato: "Sedes no habilitables", antes: "15", despues: "24", fuente: "V3, pág. 6" },
  ],
  confirmacion: null,
  lanzada: null,
};

describe("conCorrecciones", () => {
  it("cambia la fila y le dice al ideador que la corrección manda", () => {
    const corregida = conCorrecciones(accion, [{ fila: 1, valor: "28" }]);
    expect(corregida.cambios?.[0]).toEqual(accion.cambios?.[0]);
    expect(corregida.cambios?.[1]).toMatchObject({ despues: "28", propuesto: "24" });
    expect(corregida.indicaciones).toMatch(/^Usa 278 sedes[\s\S]*CORRECCIONES DEL EQUIPO[\s\S]*Sedes no habilitables: 28 \(no 24\)$/);
  });

  it("deja la propuesta igual sin correcciones, con el mismo valor o con una fila que no existe", () => {
    for (const correcciones of [[], [{ fila: 0, valor: "278" }], [{ fila: 9, valor: "1" }]]) expect(conCorrecciones(accion, correcciones)).toBe(accion);
  });
});
