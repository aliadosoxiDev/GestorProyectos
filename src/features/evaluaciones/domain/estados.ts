import type { EstadoEvaluacion } from "@/db/schema";

/** Estados en los que el agente todavía está trabajando. */
const EN_PROCESO: ReadonlySet<EstadoEvaluacion> = new Set(["pendiente", "en_curso"]);

export const evaluacionEnProceso = (estado: EstadoEvaluacion) => EN_PROCESO.has(estado);

/**
 * Tiempo sin avanzar tras el que una evaluación en proceso se da por vencida:
 * la corrida se perdió en Inngest y nadie la marcará fallida. Cada paso la
 * avanza al empezar, y ninguno tarda tanto.
 */
export const VENCE_SIN_AVANZAR_MS = 60 * 60 * 1000;

/** Momento antes del cual una evaluación que no avanzó está vencida. */
export const limiteVencimiento = (ahora = new Date()) => new Date(ahora.getTime() - VENCE_SIN_AVANZAR_MS);

/** Si la evaluación sigue en proceso pero hace mucho que no avanza. */
export const evaluacionVencida = (e: { estado: EstadoEvaluacion; updatedAt: Date }, ahora = new Date()) =>
  evaluacionEnProceso(e.estado) && e.updatedAt < limiteVencimiento(ahora);

