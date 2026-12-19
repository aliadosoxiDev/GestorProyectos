import type { TonoAgente } from "@/components/hugo/agente-hugo";
import type { EstadoIdeacion, Ideacion } from "@/db/schema";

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

/**
 * Si el proyecto todavía no tiene una idea sobre la cual conversar: no hay
 * ideación, la última falló o se venció, o terminó sin perfil. Entonces lo que
 * el equipo le escribe a Hugo son preguntas de antes de idear, y Idear lanza
 * la primera versión.
 */
export function sinIdeaPropuesta(
  ultima: { estado: EstadoIdeacion; perfil: unknown; updatedAt: Date } | undefined,
  ahora = new Date(),
): boolean {
  if (!ultima || ideacionVencida(ultima, ahora)) return true;
  if (ideacionEnProceso(ultima.estado)) return false;
  if (ultima.estado === "esperando_revision") return false;
  return !(ultima.estado === "aprobada" && ultima.perfil);
}

/** Qué se ve mientras los agentes trabajan. */
export const PASOS_EN_PROCESO: Record<"pendiente" | "investigando" | "ideando" | "validando", string> = {
  pendiente: "En cola",
  investigando: "Hugo investiga el territorio en internet",
  ideando: "Hugo arma el perfil de la idea",
  validando: "El validador revisa la idea",
};

/**
 * Lo que Hugo hace ahora, como último paso de la traza. La traza solo anota
 * lo terminado: sin este paso, mientras lee un expediente grande el último
 * resultado (p. ej. la investigación) parece la tarea en curso.
 */
export function pasoEnCurso(estado: EstadoIdeacion, rondas: number, eventos: readonly { tipo: string }[]): string | null {
  switch (estado) {
    case "investigando":
      return "Busca en internet datos del territorio";
    case "ideando":
      if (rondas > 1) return "Corrige el perfil con las observaciones del validador";
      if (eventos.some((e) => e.tipo === "preguntas")) return "Arma el perfil con las respuestas del equipo";
      return "Lee el expediente y arma el perfil";
    case "validando":
      return rondas > 1 ? `El validador revisa la versión ${rondas}` : "El validador revisa el perfil";
    default:
      return null;
  }
}

/** Cómo se pinta un paso de la etapa de ideación. */
export type EstadoPasoIdeacion = "hecho" | "actual" | "pendiente" | "alerta";

/** Estado de un paso con el texto corto que lo acompaña. */
export type PasoConEstado = { estado: EstadoPasoIdeacion; detalle: string };

/** Estado del paso de la idea según la última ideación del proyecto. */
export function estadoPasoIdea(
  ideacion: Pick<Ideacion, "estado" | "updatedAt" | "perfil" | "validacion"> | undefined,
  ahora = new Date(),
): PasoConEstado {
  if (!ideacion) return { estado: "actual", detalle: "Lista para idear" };
  if (ideacion.estado === "esperando_respuestas") return { estado: "actual", detalle: "Hugo tiene preguntas" };
  if (ideacionVencida(ideacion, ahora)) return { estado: "alerta", detalle: "Sin avance, intenta de nuevo" };
  if (ideacionEnProceso(ideacion.estado)) {
    return { estado: "actual", detalle: PASOS_EN_PROCESO[ideacion.estado as keyof typeof PASOS_EN_PROCESO] ?? "Trabajando" };
  }
  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return { estado: "alerta", detalle: "Falló, intenta de nuevo" };
  }
  if (ideacion.estado === "esperando_revision") return { estado: "actual", detalle: "Espera tu revisión" };
  if (ideacion.estado === "rechazada") return { estado: "alerta", detalle: "Ajustes solicitados" };
  return { estado: "hecho", detalle: "Aprobada" };
}

/** Estado del agente ideador para mostrarlo en la tarjeta y en la pestaña del panel. */
export function estadoAgenteIdeacion(
  ideacion: Pick<Ideacion, "estado" | "updatedAt"> | undefined,
  editable: boolean,
): { estado: string; tono: TonoAgente; requiereAccion: boolean; enProceso: boolean } {
  if (!ideacion) return { estado: "Sin iniciar", tono: editable ? "accion" : "neutro", requiereAccion: editable, enProceso: false };
  if (ideacionVencida(ideacion)) return { estado: "Detenida", tono: "alerta", requiereAccion: editable, enProceso: false };
  switch (ideacion.estado) {
    case "pendiente":
    case "investigando":
    case "ideando":
    case "validando":
      return { estado: "En proceso", tono: "trabajando", requiereAccion: false, enProceso: true };
    case "esperando_respuestas":
      return { estado: "Espera respuestas", tono: "accion", requiereAccion: editable, enProceso: false };
    case "esperando_revision":
      return { estado: "Lista para revisar", tono: "accion", requiereAccion: editable, enProceso: false };
    case "aprobada":
      return { estado: "Aprobada", tono: "exito", requiereAccion: false, enProceso: false };
    case "rechazada":
      return { estado: "Ajustes pedidos", tono: "alerta", requiereAccion: false, enProceso: false };
    case "fallida":
      return { estado: "Con error", tono: "error", requiereAccion: editable, enProceso: false };
  }
}
