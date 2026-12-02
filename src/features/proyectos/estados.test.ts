import { describe, expect, it } from "vitest";
import { esColumnaAutomatica, puedeMover } from "./estados";

describe("transiciones manuales del tablero", () => {
  it("no deja mover a mano las etapas del flujo de evaluación", () => {
    expect(puedeMover("borrador", "en_formulacion")).toBe(false);
    expect(puedeMover("en_revision", "en_formulacion")).toBe(false);
    expect(puedeMover("en_formulacion", "en_revision")).toBe(false);
    expect(puedeMover("en_formulacion", "radicado")).toBe(false);
  });

  it("deja avanzar y retroceder entre las etapas manuales", () => {
    expect(puedeMover("en_formulacion", "listo")).toBe(true);
    expect(puedeMover("listo", "radicado")).toBe(true);
    expect(puedeMover("radicado", "aprobado")).toBe(true);
    expect(puedeMover("aprobado", "radicado")).toBe(true);
  });

  it("marca como automáticas solo las columnas que nadie mueve a mano", () => {
    expect(["borrador", "en_evaluacion", "en_revision"].every((e) => esColumnaAutomatica(e as never))).toBe(true);
    expect(esColumnaAutomatica("en_formulacion")).toBe(false);
    expect(esColumnaAutomatica("listo")).toBe(false);
  });
});
