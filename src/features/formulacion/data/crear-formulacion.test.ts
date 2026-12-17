import { describe, expect, it } from "vitest";
import { ESTADOS_FORMULACION_EN_PROCESO, estadoFormulacion } from "@/db/schema";
import { formulacionEnProceso } from "../domain/estados";

describe("índice de una formulación en proceso", () => {
  it("cubre los mismos estados que formulacionEnProceso", () => {
    expect(estadoFormulacion.enumValues.filter(formulacionEnProceso)).toEqual([...ESTADOS_FORMULACION_EN_PROCESO]);
  });
});
