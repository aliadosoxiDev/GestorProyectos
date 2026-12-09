import type { EstadoIdeacion } from "@/db/schema";

/** Estados en que los agentes todavía trabajan, o esperan al equipo para seguir. */
const EN_PROCESO: ReadonlySet<EstadoIdeacion> = new Set(["pendiente", "investigando", "esperando_respuestas", "ideando", "validando"]);

/** Estados en que los agentes trabajan sin esperar respuesta humana. */
const TRABAJANDO: ReadonlySet<EstadoIdeacion> = new Set(["pendiente", "investigando", "ideando", "validando"]);

export const ideacionEnProceso = (estado: EstadoIdeacion) => EN_PROCESO.has(estado);

/**
 * Tiempo sin avanzar tras el que una ideación activa se da por vencida: la
 * corrida se canceló o se perdió en Inngest y nunca la marcará fallida.
 * Cada paso la avanza al empezar, y ninguno tarda tanto.
 */
export const VENCE_SIN_AVANZAR_MS = 60 * 60 * 1000;

/** Momento antes del cual una ideación que no avanzó está vencida. */
export const limiteVencimiento = (ahora = new Date()) => new Date(ahora.getTime() - VENCE_SIN_AVANZAR_MS);

/** Si la ideación sigue activa pero hace mucho que la corrida no avanza. */
export const ideacionVencida = (i: { estado: EstadoIdeacion; updatedAt: Date }, ahora = new Date()) =>
  TRABAJANDO.has(i.estado) && i.updatedAt < limiteVencimiento(ahora);

/** Qué se ve mientras los agentes trabajan. */
export const PASOS_EN_PROCESO: Record<"pendiente" | "investigando" | "ideando" | "validando", string> = {
  pendiente: "En cola",
  investigando: "Hugo investiga el territorio en internet",
  ideando: "Hugo arma el perfil de la idea",
  validando: "El validador revisa la idea",
};
