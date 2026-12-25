import { describe, expect, it } from "vitest";
import { ESTADOS_EVALUACION_EN_PROCESO, estadoEvaluacion } from "@/db/schema";
import { evaluacionEnProceso } from "../domain/estados";

describe("estados de una evaluación en proceso", () => {
  it("la base y la página cuentan los mismos", () => {
    expect(estadoEvaluacion.enumValues.filter(evaluacionEnProceso)).toEqual([...ESTADOS_EVALUACION_EN_PROCESO]);
  });
});
