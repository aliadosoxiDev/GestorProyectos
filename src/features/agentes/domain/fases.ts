import type { EstadoProyecto, FaseHilo } from "@/db/schema";
import { etapaDe } from "@/features/proyectos/domain/etapas";

/** Las etapas en que Hugo trabaja con el proyecto entero. En Ideación trabaja sobre la idea. */
export const FASES_AGENTE = ["estructuracion", "formulacion"] as const;
export type FaseAgente = (typeof FASES_AGENTE)[number];

export const NOMBRE_AGENTE: Record<FaseHilo, string> = {
  ideacion: "Agente ideador",
  estructuracion: "Agente evaluador",
  formulacion: "Agente formulador",
};

export const NOMBRE_ETAPA: Record<FaseAgente, string> = {
  estructuracion: "Estructuración",
  formulacion: "Formulación",
};

/** Las tres etapas, para los hilos que vienen de cualquiera. */
export const NOMBRE_FASE: Record<FaseHilo, string> = { ideacion: "Ideación", ...NOMBRE_ETAPA };

/**
 * Estados del proyecto en que está cada etapa. Ya no abren ni cierran el hilo:
 * deciden qué contexto lee Hugo primero, qué le sugiere al equipo y los
 * compromisos que mueven el proyecto (aprobar la evaluación pasa a Formulación).
 */
const ESTADOS_ETAPA: Record<FaseAgente, ReadonlySet<EstadoProyecto>> = {
  estructuracion: new Set(["expediente", "en_evaluacion", "en_revision"]),
  formulacion: new Set(["en_formulacion"]),
};

export const enEtapa = (fase: FaseAgente, estado: EstadoProyecto) => ESTADOS_ETAPA[fase].has(estado);

/** Con qué etapa contesta Hugo según el estado del proyecto, o null en Ideación. No depende de dónde se abrió el hilo. */
export function faseDelProyecto(estado: EstadoProyecto): FaseAgente | null {
  const { id } = etapaDe(estado);
  return id === "ideacion" ? null : id;
}

/** Desde que se declara listo, lo que se radica no cambia: Hugo contesta, pero no cambia ni lanza nada. */
const ESTADOS_CERRADOS: ReadonlySet<EstadoProyecto> = new Set(["listo", "radicado", "aprobado", "rechazado"]);

/** Por qué Hugo no puede cambiar ni lanzar nada en el proyecto, o null si puede. */
export function motivoProyectoCerrado(estado: EstadoProyecto): string | null {
  if (!ESTADOS_CERRADOS.has(estado)) return null;
  return estado === "listo"
    ? "El proyecto ya está listo para radicar: lo que se radica no cambia desde el chat."
    : "El proyecto ya se radicó: lo que se radicó no cambia desde el chat.";
}
