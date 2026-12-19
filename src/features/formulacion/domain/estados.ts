import type { TonoAgente } from "@/components/hugo/agente-hugo";
import type { EstadoFormulacion, Formulacion } from "@/db/schema";

/** Los dictámenes anteriores al versionado solo cubren la redacción original. */
export function dictamenVigente(f: { edicionesDocumento: number; validacion: { edicion?: number; pasa: boolean } | null }) {
  return !!f.validacion && (f.validacion.edicion ?? 0) === f.edicionesDocumento;
}

/** El validador dio por bueno la edición vigente: sin eso el documento no se aprueba. */
export function dictamenFavorable(f: { edicionesDocumento: number; validacion: { edicion?: number; pasa: boolean } | null }) {
  return dictamenVigente(f) && f.validacion!.pasa;
}

/** Lo que se le pide a Hugo cuando el validador dejó observaciones graves en el documento técnico. */
export const PEDIDO_OBSERVACIONES_DOCUMENTO = "Resume las observaciones graves del validador y corrige los capítulos que las tienen.";

/** Estados en que los agentes todavía trabajan. */
const EN_PROCESO: ReadonlySet<EstadoFormulacion> = new Set(["pendiente", "redactando", "validando", "compilando"]);

export const formulacionEnProceso = (estado: EstadoFormulacion) => EN_PROCESO.has(estado);

/**
 * Tiempo sin avanzar tras el que una formulación en proceso se da por vencida:
 * la corrida se canceló o se perdió en Inngest y nunca la marcará fallida.
 * Cada paso la avanza al empezar, y ninguno tarda tanto.
 */
export const VENCE_SIN_AVANZAR_MS = 60 * 60 * 1000;

/** Momento antes del cual una formulación que no avanzó está vencida. */
export const limiteVencimiento = (ahora = new Date()) => new Date(ahora.getTime() - VENCE_SIN_AVANZAR_MS);

/** Si la formulación sigue en proceso pero hace mucho que no avanza. */
export const formulacionVencida = (f: { estado: EstadoFormulacion; updatedAt: Date }, ahora = new Date()) =>
  formulacionEnProceso(f.estado) && f.updatedAt < limiteVencimiento(ahora);

export const PASOS_FORMULACION = ["redactando", "validando", "compilando"] as const;

/** Qué se ve mientras los agentes trabajan. */
export const PASOS_EN_PROCESO: Record<(typeof PASOS_FORMULACION)[number], string> = {
  redactando: "Hugo redacta el documento técnico por capítulos",
  validando: "El validador revisa el documento",
  compilando: "Se arma el PDF",
};

/** Estado del agente formulador para mostrarlo en la tarjeta y en la pestaña del panel. */
export function estadoAgenteFormulacion(
  formulacion: Pick<Formulacion, "estado" | "updatedAt"> | undefined,
  editable: boolean,
): { estado: string; tono: TonoAgente; requiereAccion: boolean; enProceso: boolean } {
  if (!formulacion) return { estado: "Sin redactar", tono: editable ? "accion" : "neutro", requiereAccion: editable, enProceso: false };
  if (formulacionVencida(formulacion)) return { estado: "Detenida", tono: "alerta", requiereAccion: editable, enProceso: false };
  if (formulacionEnProceso(formulacion.estado)) return { estado: "En proceso", tono: "trabajando", requiereAccion: false, enProceso: true };
  switch (formulacion.estado) {
    case "esperando_revision":
      return { estado: "Lista para revisar", tono: "accion", requiereAccion: editable, enProceso: false };
    case "aprobada":
      return { estado: "Aprobada", tono: "exito", requiereAccion: false, enProceso: false };
    case "rechazada":
      return { estado: "Ajustes pedidos", tono: "alerta", requiereAccion: false, enProceso: false };
    case "fallida":
      return { estado: "Con error", tono: "error", requiereAccion: editable, enProceso: false };
    default:
      return { estado: "Lista", tono: "neutro", requiereAccion: false, enProceso: false };
  }
}
