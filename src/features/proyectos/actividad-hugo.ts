import type { EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion } from "@/db/schema";

/** Vigencia antes de considerar caída una corrida sin avance (misma ventana que ideación y formulación). */
export const VIGENCIA_CORRIDA_MS = 60 * 60 * 1000;

/** Vigencia del llenado de formatos antes de considerarlo caído. */
export const VIGENCIA_FORMATOS_MS = 20 * 60_000;

export type EtapaActividadHugo = "ideacion" | "formatos" | "evaluacion" | "formulacion";

export type ActividadHugo = {
  etapa: EtapaActividadHugo;
  /** Etiqueta corta para tarjetas, carpetas y barra de filtros. */
  etiqueta: string;
  /** Descripción completa para tooltip o lector de pantalla. */
  detalle: string;
};

const ACTIVIDAD_FORMULACION: Partial<Record<EstadoFormulacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por redactar el documento técnico",
  },
  redactando: {
    etiqueta: "Hugo redacta…",
    detalle: "Hugo redacta el documento técnico por capítulos",
  },
  validando: {
    etiqueta: "Validando documento…",
    detalle: "El validador revisa el documento técnico",
  },
  compilando: {
    etiqueta: "Armando PDF…",
    detalle: "Se compila el PDF del documento técnico",
  },
};

const ACTIVIDAD_EVALUACION: Partial<Record<EstadoEvaluacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por evaluar el expediente",
  },
  en_curso: {
    etiqueta: "Hugo evalúa…",
    detalle: "Hugo contrasta el expediente con los requisitos",
  },
};

const ACTIVIDAD_IDEACION: Partial<Record<EstadoIdeacion, Omit<ActividadHugo, "etapa">>> = {
  pendiente: {
    etiqueta: "Hugo en cola…",
    detalle: "Hugo está por iniciar la ideación",
  },
  investigando: {
    etiqueta: "Hugo investiga…",
    detalle: "Hugo investiga el territorio en internet",
  },
  ideando: {
    etiqueta: "Hugo arma la idea…",
    detalle: "Hugo arma el perfil de la idea",
  },
  validando: {
    etiqueta: "Validando la idea…",
    detalle: "El validador revisa la propuesta de idea",
  },
};

export type EstadosTrabajoHugo = {
  ideacion: EstadoIdeacion | null;
  llenandoFormatos: boolean;
  evaluacion: EstadoEvaluacion | null;
  formulacion: EstadoFormulacion | null;
};

/**
 * Resume si Hugo está ejecutando alguna tarea activa en el proyecto. Prioriza
 * la etapa más avanzada del ciclo si coincidieran dos procesos.
 */
export function resolverActividadHugo({
  ideacion,
  llenandoFormatos,
  evaluacion,
  formulacion,
}: EstadosTrabajoHugo): ActividadHugo | null {
  if (formulacion && ACTIVIDAD_FORMULACION[formulacion]) {
    return { etapa: "formulacion", ...ACTIVIDAD_FORMULACION[formulacion] };
  }
  if (evaluacion && ACTIVIDAD_EVALUACION[evaluacion]) {
    return { etapa: "evaluacion", ...ACTIVIDAD_EVALUACION[evaluacion] };
  }
  if (llenandoFormatos) {
    return {
      etapa: "formatos",
      etiqueta: "Hugo llena formatos…",
      detalle: "Hugo diligencia los formatos del expediente",
    };
  }
  if (ideacion && ACTIVIDAD_IDEACION[ideacion]) {
    return { etapa: "ideacion", ...ACTIVIDAD_IDEACION[ideacion] };
  }
  return null;
}
