import { describe, expect, it } from "vitest";
import { resolverActividadHugo } from "./actividad-hugo";

const SIN_TRABAJO = {
  ideacion: null,
  llenandoFormatos: false,
  evaluacion: null,
  formulacion: null,
} as const;

describe("resolverActividadHugo", () => {
  it("devuelve null cuando no hay procesos activos", () => {
    expect(resolverActividadHugo(SIN_TRABAJO)).toBeNull();
  });

  it("ignora estados en espera humana o terminados", () => {
    expect(
      resolverActividadHugo({
        ideacion: "esperando_respuestas",
        llenandoFormatos: false,
        evaluacion: "esperando_revision",
        formulacion: "aprobada",
      }),
    ).toBeNull();
  });

  it("identifica cada etapa activa de Hugo", () => {
    expect(resolverActividadHugo({ ...SIN_TRABAJO, ideacion: "investigando" })).toMatchObject({
      etapa: "ideacion",
      etiqueta: "Hugo investiga…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, llenandoFormatos: true })).toMatchObject({
      etapa: "formatos",
      etiqueta: "Hugo llena formatos…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, evaluacion: "en_curso" })).toMatchObject({
      etapa: "evaluacion",
      etiqueta: "Hugo evalúa…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, formulacion: "redactando" })).toMatchObject({
      etapa: "formulacion",
      etiqueta: "Hugo redacta…",
    });
  });

  it("prioriza la etapa más avanzada si coinciden tareas", () => {
    expect(
      resolverActividadHugo({
        ideacion: "ideando",
        llenandoFormatos: true,
        evaluacion: "en_curso",
        formulacion: "compilando",
      }),
    ).toMatchObject({ etapa: "formulacion", etiqueta: "Armando PDF…" });

    expect(
      resolverActividadHugo({
        ideacion: "ideando",
        llenandoFormatos: true,
        evaluacion: null,
        formulacion: null,
      }),
    ).toMatchObject({ etapa: "formatos" });
  });
});
