import { describe, expect, it } from "vitest";
import type { EstadoEvaluacion } from "@/db/schema";
import { cumplimientoDe, evaluacionDesactualizada, pasosDelProyecto } from "./pasos";

const antes = new Date("2026-01-01T10:00:00Z");
const despues = new Date("2026-01-01T12:00:00Z");
const doc = (createdAt = antes) => ({ createdAt });
const evaluacion = (estado: EstadoEvaluacion) => ({
  estado,
  createdAt: new Date("2026-01-01T11:00:00Z"),
  resultados: [{ veredicto: "cumple" as const }, { veredicto: "no_cumple" as const }, { veredicto: "no_aplica" as const }],
});
const estados = (entrada: Parameters<typeof pasosDelProyecto>[0]) => pasosDelProyecto(entrada).map((p) => p.estado);

describe("pasosDelProyecto", () => {
  it("sin documentos, el paso actual es el expediente", () => {
    expect(estados({ documentos: [] })).toEqual(["actual", "pendiente", "pendiente"]);
  });

  it("con documentos y sin evaluación, toca evaluar", () => {
    expect(estados({ documentos: [doc()] })).toEqual(["hecho", "actual", "pendiente"]);
  });

  it("evaluación en curso", () => {
    expect(estados({ documentos: [doc()], evaluacion: evaluacion("en_curso") })).toEqual(["hecho", "actual", "pendiente"]);
  });

  it("esperando revisión, toca decidir y muestra el cumplimiento", () => {
    const pasos = pasosDelProyecto({ documentos: [doc()], evaluacion: evaluacion("esperando_revision") });
    expect(pasos.map((p) => p.estado)).toEqual(["hecho", "hecho", "actual"]);
    expect(pasos[1].detalle).toBe("50% de cumplimiento");
  });

  it("rechazada, vuelve al expediente", () => {
    expect(estados({ documentos: [doc()], evaluacion: evaluacion("rechazada") })).toEqual(["actual", "hecho", "alerta"]);
  });

  it("aprobada, todo listo", () => {
    expect(estados({ documentos: [doc()], evaluacion: evaluacion("aprobada") })).toEqual(["hecho", "hecho", "hecho"]);
  });

  it("fallida, alerta en la evaluación", () => {
    expect(estados({ documentos: [doc()], evaluacion: evaluacion("fallida") })).toEqual(["hecho", "alerta", "pendiente"]);
  });

  it("documentos nuevos tras la evaluación la marcan desactualizada", () => {
    const entrada = { documentos: [doc(), doc(despues)], evaluacion: evaluacion("esperando_revision") };
    expect(evaluacionDesactualizada(entrada)).toBe(true);
    expect(pasosDelProyecto(entrada)[1]).toMatchObject({ estado: "alerta", detalle: "Hay documentos nuevos" });
  });
});

describe("cumplimientoDe", () => {
  it("el porcentaje ignora los que no aplican", () => {
    expect(cumplimientoDe([{ veredicto: "cumple" }, { veredicto: "parcial" }, { veredicto: "no_aplica" }])).toMatchObject({
      evaluables: 2,
      porcentaje: 50,
    });
  });

  it("sin requisitos aplicables no hay porcentaje", () => {
    expect(cumplimientoDe([{ veredicto: "no_aplica" }]).porcentaje).toBeNull();
  });
});
