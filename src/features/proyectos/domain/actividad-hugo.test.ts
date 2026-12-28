import { describe, expect, it } from "vitest";
import { resolverActividadHugo } from "./actividad-hugo";

const SIN_TRABAJO = {
  estadoProyecto: "ideacion" as const,
  ideacion: null,
  llenandoFormatos: false,
  preparandoCertificados: false,
  redactandoCertificados: false,
  armandoPresupuesto: false,
  evaluacion: null,
  formulacion: null,
};

describe("resolverActividadHugo", () => {
  it("devuelve null cuando no hay procesos activos ni esperas", () => {
    expect(resolverActividadHugo(SIN_TRABAJO)).toBeNull();
  });

  it("ignora estados cerrados o evaluaciones esperando revisión (ya tienen badge propio)", () => {
    expect(
      resolverActividadHugo({
        ...SIN_TRABAJO,
        estadoProyecto: "en_revision",
        ideacion: "aprobada",
        llenandoFormatos: false,
        evaluacion: "esperando_revision",
        formulacion: null,
      }),
    ).toBeNull();
  });

  it("identifica cada etapa activa de Hugo", () => {
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "ideacion", ideacion: "investigando" })).toMatchObject({
      etapa: "ideacion",
      estado: "trabajando",
      etiqueta: "Hugo investiga…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, llenandoFormatos: true })).toMatchObject({
      etapa: "formatos",
      estado: "trabajando",
      etiqueta: "Hugo llena formatos…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "en_evaluacion", evaluacion: "en_curso" })).toMatchObject({
      etapa: "evaluacion",
      estado: "trabajando",
      etiqueta: "Hugo evalúa…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "en_formulacion", formulacion: "redactando" })).toMatchObject({
      etapa: "formulacion",
      estado: "trabajando",
      etiqueta: "Hugo redacta…",
    });
  });

  it("detecta cuando Hugo espera respuestas o revisión humana en ideación y formulación", () => {
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "ideacion", ideacion: "esperando_respuestas" })).toMatchObject({
      etapa: "ideacion",
      estado: "esperando_respuesta",
      etiqueta: "Hugo tiene preguntas",
      accion: "Responder",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "ideacion", ideacion: "esperando_revision" })).toMatchObject({
      etapa: "ideacion",
      estado: "por_revisar",
      etiqueta: "Idea por revisar",
      accion: "Revisar",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "en_formulacion", formulacion: "esperando_revision" })).toMatchObject({
      etapa: "formulacion",
      estado: "por_revisar",
      etiqueta: "Documento por revisar",
      accion: "Revisar",
    });
  });

  it("no muestra ideación ni formulación pendientes si el proyecto ya cambió de etapa", () => {
    expect(
      resolverActividadHugo({
        ...SIN_TRABAJO,
        estadoProyecto: "expediente",
        ideacion: "esperando_respuestas",
      }),
    ).toBeNull();
    expect(
      resolverActividadHugo({
        ...SIN_TRABAJO,
        estadoProyecto: "listo",
        formulacion: "esperando_revision",
      }),
    ).toBeNull();
  });

  it("prioriza la etapa más avanzada si coinciden tareas", () => {
    expect(
      resolverActividadHugo({
        ...SIN_TRABAJO,
        estadoProyecto: "en_formulacion",
        ideacion: "ideando",
        llenandoFormatos: true,
        evaluacion: "en_curso",
        formulacion: "compilando",
      }),
    ).toMatchObject({ etapa: "formulacion", etiqueta: "Armando PDF…" });

    expect(
      resolverActividadHugo({
        ...SIN_TRABAJO,
        estadoProyecto: "ideacion",
        ideacion: "ideando",
        llenandoFormatos: true,
        evaluacion: null,
        formulacion: null,
      }),
    ).toMatchObject({ etapa: "formatos" });
  });

  it("muestra los certificados y el presupuesto en cualquier etapa del proyecto", () => {
    expect(resolverActividadHugo({ ...SIN_TRABAJO, ideacion: "aprobada", redactandoCertificados: true })).toMatchObject({
      etapa: "certificados",
      estado: "trabajando",
      etiqueta: "Hugo redacta certificados…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "expediente", preparandoCertificados: true })).toMatchObject({
      etapa: "certificados",
      etiqueta: "Hugo prepara certificados…",
    });
    expect(resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "expediente", armandoPresupuesto: true })).toMatchObject({
      etapa: "presupuesto",
      estado: "trabajando",
    });
  });

  it("lo que está en marcha va antes que lo que espera al equipo", () => {
    expect(
      resolverActividadHugo({ ...SIN_TRABAJO, estadoProyecto: "en_formulacion", formulacion: "esperando_revision", redactandoCertificados: true }),
    ).toMatchObject({ etapa: "certificados", estado: "trabajando" });
  });
});
