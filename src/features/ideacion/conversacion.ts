import type { MensajeIdea } from "@/db/schema";

/**
 * Tiempo tras el que un mensaje del equipo sin respuesta se da por perdido
 * (la corrida falló sin avisar): el hilo deja de esperar y se puede escribir otra vez.
 */
export const ESPERA_RESPUESTA_HUGO_MS = 5 * 60 * 1000;

/** Si Hugo está contestando el último mensaje del equipo. */
export function hugoContestando(conversacion: MensajeIdea[], ahora = new Date()) {
  const ultimo = conversacion.at(-1);
  return ultimo?.de === "equipo" && new Date(ultimo.en).getTime() > ahora.getTime() - ESPERA_RESPUESTA_HUGO_MS;
}
