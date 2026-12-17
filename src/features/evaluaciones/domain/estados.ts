import type { TonoAgente } from "@/components/hugo/agente-hugo";
import type { EstadoEvaluacion } from "@/db/schema";

/** Estados en los que el agente todavía está trabajando. */
const EN_PROCESO: ReadonlySet<EstadoEvaluacion> = new Set(["pendiente", "en_curso"]);

export const evaluacionEnProceso = (estado: EstadoEvaluacion) => EN_PROCESO.has(estado);

/** Estado del agente evaluador para mostrarlo en la tarjeta y en la pestaña del panel. */
export function estadoAgenteEstructuracion(
  evaluacion: { estado: EstadoEvaluacion } | undefined,
  tieneDocumentos: boolean,
  desactualizada: boolean,
  editable: boolean,
): { estado: string; tono: TonoAgente; requiereAccion: boolean; enProceso: boolean } {
  if (evaluacion && evaluacionEnProceso(evaluacion.estado)) {
    return { estado: "Evaluando", tono: "trabajando", requiereAccion: false, enProceso: true };
  }
  if (!tieneDocumentos) return { estado: "Sin soportes", tono: "neutro", requiereAccion: false, enProceso: false };
  if (!evaluacion) return { estado: "Lista para evaluar", tono: editable ? "accion" : "neutro", requiereAccion: editable, enProceso: false };
  if (desactualizada) return { estado: "Desactualizada", tono: "alerta", requiereAccion: editable, enProceso: false };
  switch (evaluacion.estado) {
    case "esperando_revision":
      return { estado: "Espera decisión", tono: "accion", requiereAccion: editable, enProceso: false };
    case "aprobada":
      return { estado: "Aprobada", tono: "exito", requiereAccion: false, enProceso: false };
    case "rechazada":
      return { estado: "Rechazada", tono: "error", requiereAccion: false, enProceso: false };
    case "fallida":
      return { estado: "Con error", tono: "error", requiereAccion: editable, enProceso: false };
    default:
      return { estado: "Lista", tono: "neutro", requiereAccion: false, enProceso: false };
  }
}
