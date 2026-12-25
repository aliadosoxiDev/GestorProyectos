import { describe, expect, it } from "vitest";
import { trabajosEnCurso } from "./trabajos";

const ahora = new Date("2026-12-25T12:00:00Z");
const hace = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000);
const nada = {
  proyectoId: "p1", ideacion: null, formatos: [], evaluacion: null, presupuesto: null,
  paquete: { plan: null, certificados: [] }, formulacion: null,
};
const enMarcha = (updatedAt: Date) => ({
  proyectoId: "p1",
  ideacion: { id: "i1", estado: "investigando" as const, updatedAt },
  formatos: [{ estado: "llenando" as const, updatedAt }, { estado: "pendiente" as const, updatedAt }, { estado: "listo" as const, updatedAt }],
  evaluacion: { id: "e1", estado: "pendiente" as const, updatedAt },
  presupuesto: { estado: "armando" as const, armandoDesde: updatedAt, updatedAt, error: null },
  paquete: {
    plan: { estado: "listo" as const, updatedAt },
    certificados: [{ estado: "redactando" as const, updatedAt, descartado: false }, { estado: "pendiente" as const, updatedAt, descartado: true }],
  },
  formulacion: { id: "f1", estado: "redactando" as const, updatedAt },
});

describe("trabajos de Hugo en curso", () => {
  it("lista cada uno con lo que recibe su acción de detener", () => {
    const trabajos = trabajosEnCurso(enMarcha(hace(1)), ahora);
    expect(trabajos.map((t) => [t.tipo, t.id])).toEqual([
      ["idea", "i1"], ["formatos", "p1"], ["certificados", "p1"], ["presupuesto", "p1"], ["evaluacion", "e1"], ["documento", "f1"],
    ]);
    expect(trabajos.map((t) => t.detalle)).toMatchObject({ 1: "Faltan 2 por llenar", 2: "Falta 1 por redactar", 4: "En cola" });
  });

  it("no cuenta los que se cayeron", () => {
    expect(trabajosEnCurso(enMarcha(hace(120)), ahora)).toEqual([]);
  });

  it("no cuenta lo que espera al equipo ni lo terminado", () => {
    expect(trabajosEnCurso(nada, ahora)).toEqual([]);
    expect(trabajosEnCurso({
      ...nada,
      ideacion: { id: "i1", estado: "esperando_respuestas", updatedAt: ahora },
      evaluacion: { id: "e1", estado: "fallida", updatedAt: ahora },
      formulacion: { id: "f1", estado: "esperando_revision", updatedAt: ahora },
    }, ahora)).toEqual([]);
  });

  it("dice que prepara el paquete antes que los documentos que esperan", () => {
    const paquete = { plan: { estado: "redactando" as const, updatedAt: ahora }, certificados: [{ estado: "pendiente" as const, updatedAt: ahora, descartado: false }] };
    expect(trabajosEnCurso({ ...nada, paquete }, ahora).map((t) => t.detalle)).toEqual(["Hugo prepara el paquete"]);
  });
});
