import { describe, expect, it } from "vitest";
import { COLUMNAS, destinoEnColumna, destinosManuales, ESTADOS, estadoConEtapa, motivoNoMover, pasaPorAsistente, puedeMover, radicacionAlMover } from "./estados";

const columna = (id: string) => COLUMNAS.find((c) => c.id === id)!;

describe("columnas del tablero", () => {
  it("cada estado está en exactamente una columna", () => {
    const estados = COLUMNAS.flatMap((c) => c.estados);
    expect([...estados].sort()).toEqual([...ESTADOS].sort());
  });

  it("nombra el estado con su etapa cuando la columna agrupa varios", () => {
    expect(estadoConEtapa("en_revision")).toBe("Estructuración, revisión humana");
    expect(estadoConEtapa("radicado")).toBe("Radicado");
  });
});

describe("transiciones manuales del tablero", () => {
  it("no deja mover a mano las etapas del flujo de evaluación", () => {
    expect(puedeMover("expediente", "en_formulacion")).toBe(false);
    expect(puedeMover("en_revision", "en_formulacion")).toBe(false);
    expect(puedeMover("en_formulacion", "en_revision")).toBe(false);
    expect(puedeMover("en_formulacion", "radicado")).toBe(false);
    // Listo para radicar se declara con los controles de radicación, no se arrastra.
    expect(puedeMover("en_formulacion", "listo")).toBe(false);
    expect(puedeMover("ideacion", "en_formulacion")).toBe(false);
  });

  it("deja avanzar y retroceder entre las etapas manuales", () => {
    expect(puedeMover("ideacion", "expediente")).toBe(true);
    expect(puedeMover("expediente", "ideacion")).toBe(true);
    expect(puedeMover("listo", "radicado")).toBe(true);
    expect(puedeMover("radicado", "aprobado")).toBe(true);
    expect(puedeMover("aprobado", "radicado")).toBe(true);
  });

  it("al soltar en una columna elige el estado de entrada que admite el origen", () => {
    expect(destinoEnColumna("ideacion", columna("estructuracion"))).toBe("expediente");
    expect(destinoEnColumna("expediente", columna("ideacion"))).toBe("ideacion");
    expect(destinoEnColumna("en_revision", columna("ideacion"))).toBeUndefined();
    expect(destinoEnColumna("expediente", columna("estructuracion"))).toBeUndefined();
  });
});

describe("motivoNoMover", () => {
  it("todo estado que no se arrastra dice qué lo hace avanzar", () => {
    for (const estado of ESTADOS.filter((e) => destinosManuales(e).length === 0)) {
      expect(motivoNoMover(estado, columna("listo"))).not.toContain("no se pasa directo");
    }
    expect(motivoNoMover("listo", columna("aprobado"))).toBe("De Listo para radicar no se pasa directo a Aprobado.");
  });
});

describe("pasaPorAsistente", () => {
  it("de ideación a estructuración se pasa por el asistente, que pide la clasificación normativa", () => {
    expect(puedeMover("ideacion", "expediente")).toBe(true);
    expect(pasaPorAsistente("ideacion", "expediente")).toBe(true);
    expect(pasaPorAsistente("expediente", "ideacion")).toBe(false);
    expect(pasaPorAsistente("listo", "radicado")).toBe(false);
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
