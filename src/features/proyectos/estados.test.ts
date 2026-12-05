import { describe, expect, it } from "vitest";
import { esColumnaAutomatica, puedeMover, radicacionAlMover } from "./estados";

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

describe("radicacionAlMover", () => {
  const ahora = new Date("2026-12-04T15:00:00Z");

  it("fija la radicación al pasar de listo a radicado", () => {
    expect(radicacionAlMover("listo", "radicado", ahora)).toBe(ahora);
  });

  it("la borra al devolverlo a listo y no la toca en los demás casos", () => {
    expect(radicacionAlMover("radicado", "listo", ahora)).toBeNull();
    expect(radicacionAlMover("aprobado", "radicado", ahora)).toBeUndefined();
    expect(radicacionAlMover("radicado", "rechazado", ahora)).toBeUndefined();
  });
});
