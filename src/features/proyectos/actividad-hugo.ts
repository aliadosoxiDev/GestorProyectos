import type { EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion, EstadoProyecto } from "@/db/schema";

/** Vigencia antes de considerar caída una corrida sin avance (misma ventana que ideación y formulación). */
export const VIGENCIA_CORRIDA_MS = 60 * 60 * 1000;

/** Vigencia del llenado de formatos antes de considerarlo caído. */
export const VIGENCIA_FORMATOS_MS = 20 * 60_000;

export type EtapaActividadHugo = "ideacion" | "formatos" | "evaluacion" | "formulacion";

export type EstadoActividadHugo = "trabajando" | "esperando_respuesta" | "por_revisar";

export type ActividadHugo = {
  etapa: EtapaActividadHugo;
  estado: EstadoActividadHugo;
  /** Etiqueta corta para tarjetas, carpetas y barra de filtros. */
  etiqueta: string;
  /** Verbo corto para invitar a actuar en la tarjeta (p. ej. "Responder", "Revisar"). */
  accion?: string;
  /** Descripción completa para tooltip o lector de pantalla. */
  detalle: string;
};

const ACTIVIDAD_FORMULACION: Partial<Record<EstadoFormulacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    estado: "trabajando",
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por redactar el documento técnico",
  },
  redactando: {
    estado: "trabajando",
    etiqueta: "Hugo redacta…",
    detalle: "Hugo redacta el documento técnico por capítulos",
  },
  validando: {
    estado: "trabajando",
    etiqueta: "Validando documento…",
    detalle: "El validador revisa el documento técnico",
  },
  compilando: {
    estado: "trabajando",
    etiqueta: "Armando PDF…",
    detalle: "Se compila el PDF del documento técnico",
  },
  esperando_revision: {
    estado: "por_revisar",
    etiqueta: "Documento por revisar",
    accion: "Revisar",
    detalle: "Hugo redactó el documento técnico y espera tu revisión",
  },
};

const ACTIVIDAD_EVALUACION: Partial<Record<EstadoEvaluacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    estado: "trabajando",
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por evaluar el expediente",
  },
  en_curso: {
    estado: "trabajando",
    etiqueta: "Hugo evalúa…",
    detalle: "Hugo contrasta el expediente con los requisitos",
  },
};

const ACTIVIDAD_IDEACION: Partial<Record<EstadoIdeacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    estado: "trabajando",
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por iniciar la ideación",
  },
  investigando: {
    estado: "trabajando",
    etiqueta: "Hugo investiga…",
    detalle: "Hugo investiga el territorio en internet",
  },
  ideando: {
    estado: "trabajando",
    etiqueta: "Hugo arma la idea…",
    detalle: "Hugo arma el perfil de la idea",
  },
  validando: {
    estado: "trabajando",
    etiqueta: "Validando la idea…",
    detalle: "El validador revisa la propuesta de idea",
  },
  esperando_respuestas: {
    estado: "esperando_respuesta",
    etiqueta: "Hugo tiene preguntas",
    accion: "Responder",
    detalle: "Hugo espera tus respuestas para seguir con la idea",
  },
  esperando_revision: {
    estado: "por_revisar",
    etiqueta: "Idea por revisar",
    accion: "Revisar",
    detalle: "Hugo propuso la idea y espera tu revisión",
  },
};

export type EstadosTrabajoHugo = {
  estadoProyecto: EstadoProyecto;
  ideacion: EstadoIdeacion | null;
  llenandoFormatos: boolean;
  evaluacion: EstadoEvaluacion | null;
  formulacion: EstadoFormulacion | null;
};

/**
 * Resume la actividad o espera pendiente de Hugo en un proyecto. Prioriza la
 * etapa más avanzada si coincidieran dos procesos, y acota ideación y
 * formulación a los proyectos que siguen en esa etapa.
 */
export function resolverActividadHugo({
  estadoProyecto,
  ideacion,
  llenandoFormatos,
  evaluacion,
  formulacion,
}: EstadosTrabajoHugo): ActividadHugo | null {
  if (estadoProyecto === "en_formulacion" && formulacion && ACTIVIDAD_FORMULACION[formulacion]) {
    return { etapa: "formulacion", ...ACTIVIDAD_FORMULACION[formulacion] };
  }
  if (evaluacion && ACTIVIDAD_EVALUACION[evaluacion]) {
    return { etapa: "evaluacion", ...ACTIVIDAD_EVALUACION[evaluacion] };
  }
  if (llenandoFormatos) {
    return {
      etapa: "formatos",
      estado: "trabajando",
      etiqueta: "Hugo llena formatos…",
      detalle: "Hugo diligencia los formatos del expediente",
    };
  }
  if (estadoProyecto === "ideacion" && ideacion && ACTIVIDAD_IDEACION[ideacion]) {
    return { etapa: "ideacion", ...ACTIVIDAD_IDEACION[ideacion] };
  }
  return null;
}
