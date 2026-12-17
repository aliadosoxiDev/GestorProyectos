import type { EstadoProyecto } from "@/db/schema";

/** Las fases con un agente que trabaja en hilos aparte de la ideación. */
export const FASES_AGENTE = ["estructuracion", "formulacion"] as const;
export type FaseAgente = (typeof FASES_AGENTE)[number];

export const NOMBRE_AGENTE: Record<FaseAgente, string> = {
  estructuracion: "Agente evaluador",
  formulacion: "Agente formulador",
};

/** Estados del proyecto en que el agente de cada fase trabaja. Fuera de ellos el hilo queda de consulta. */
const ESTADOS_ABIERTOS: Record<FaseAgente, ReadonlySet<EstadoProyecto>> = {
  estructuracion: new Set(["expediente", "en_evaluacion", "en_revision"]),
  formulacion: new Set(["en_formulacion"]),
};

export const faseAbierta = (fase: FaseAgente, estado: EstadoProyecto) => ESTADOS_ABIERTOS[fase].has(estado);
