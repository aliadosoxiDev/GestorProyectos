import type { EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion, EstadoProyecto } from "@/db/schema";

/** Vigencia antes de considerar caída una corrida sin avance (misma ventana que ideación y formulación). */
export const VIGENCIA_CORRIDA_MS = 60 * 60 * 1000;

/** Vigencia del llenado de formatos antes de considerarlo caído. */
export const VIGENCIA_FORMATOS_MS = 20 * 60_000;

/** Vigencia de los certificados y de su plan (la misma de `certificados/domain/estados.ts`). */
export const VIGENCIA_CERTIFICADOS_MS = 30 * 60_000;

/** Vigencia del armado del presupuesto (la misma de `presupuesto/domain/estado.ts`). */
export const VIGENCIA_PRESUPUESTO_MS = 40 * 60_000;

export type EtapaActividadHugo = "ideacion" | "formatos" | "certificados" | "presupuesto" | "evaluacion" | "formulacion";

export type EstadoActividadHugo = "trabajando" | "esperando_respuesta" | "por_revisar";

export type ActividadHugo = {
  etapa: EtapaActividadHugo;
  estado: EstadoActividadHugo;
  /** Etiqueta corta para tarjetas, carpetas y barra de filtros. */
  etiqueta: string;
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
    detalle: "Hugo espera tus respuestas para seguir con la idea",
  },
  esperando_revision: {
    estado: "por_revisar",
    etiqueta: "Idea por revisar",
    detalle: "Hugo propuso la idea y espera tu revisión",
  },
};

export type EstadosTrabajoHugo = {
  estadoProyecto: EstadoProyecto;
  ideacion: EstadoIdeacion | null;
  llenandoFormatos: boolean;
  /** Hugo prepara la propuesta del paquete de certificados. */
  preparandoCertificados: boolean;
  redactandoCertificados: boolean;
  armandoPresupuesto: boolean;
  evaluacion: EstadoEvaluacion | null;
  formulacion: EstadoFormulacion | null;
};

/**
 * Todo lo que Hugo hace o espera en un proyecto, de la etapa más avanzada a la
 * primera. Ideación y formulación solo cuentan en los proyectos que siguen en
 * esa etapa. Certificados y presupuesto, en cualquiera.
 */
function actividadesDeHugo({
  estadoProyecto,
  ideacion,
  llenandoFormatos,
  preparandoCertificados,
  redactandoCertificados,
  armandoPresupuesto,
  evaluacion,
  formulacion,
}: EstadosTrabajoHugo): ActividadHugo[] {
  const actividades: ActividadHugo[] = [];
  if (estadoProyecto === "en_formulacion" && formulacion && ACTIVIDAD_FORMULACION[formulacion]) {
    actividades.push({ etapa: "formulacion", ...ACTIVIDAD_FORMULACION[formulacion] });
  }
  if (evaluacion && ACTIVIDAD_EVALUACION[evaluacion]) {
    actividades.push({ etapa: "evaluacion", ...ACTIVIDAD_EVALUACION[evaluacion] });
  }
  if (armandoPresupuesto) {
    actividades.push({
      etapa: "presupuesto",
      estado: "trabajando",
      etiqueta: "Hugo arma el presupuesto…",
      detalle: "Hugo arma el presupuesto y el cronograma con el expediente",
    });
  }
  if (preparandoCertificados || redactandoCertificados) {
    actividades.push({
      etapa: "certificados",
      estado: "trabajando",
      ...(preparandoCertificados
        ? { etiqueta: "Hugo prepara certificados…", detalle: "Hugo prepara el paquete de certificados de la entidad" }
        : { etiqueta: "Hugo redacta certificados…", detalle: "Hugo redacta los certificados de la entidad" }),
    });
  }
  if (llenandoFormatos) {
    actividades.push({
      etapa: "formatos",
      estado: "trabajando",
      etiqueta: "Hugo llena formatos…",
      detalle: "Hugo diligencia los formatos del expediente",
    });
  }
  if (estadoProyecto === "ideacion" && ideacion && ACTIVIDAD_IDEACION[ideacion]) {
    actividades.push({ etapa: "ideacion", ...ACTIVIDAD_IDEACION[ideacion] });
  }
  return actividades;
}

/** Resume la actividad en una sola: lo que está en marcha va antes que lo que espera al equipo. */
export function resolverActividadHugo(estados: EstadosTrabajoHugo): ActividadHugo | null {
  const actividades = actividadesDeHugo(estados);
  return actividades.find((a) => a.estado === "trabajando") ?? actividades[0] ?? null;
}

/** Lo que Hugo espera del equipo, aunque al mismo tiempo trabaje en otra cosa. */
export const resolverEsperaHugo = (estados: EstadosTrabajoHugo): ActividadHugo | null =>
  actividadesDeHugo(estados).find((a) => a.estado !== "trabajando") ?? null;
