import "server-only";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { formulacionCancelada, formulacionSolicitada } from "@/inngest/events";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { crearFormulacion } from "../data/crear-formulacion";
import { marcarFormulacionFallida } from "../data/marcar-formulacion-fallida";
import { obtenerUltimaFormulacion } from "../data/obtener-ultima-formulacion";
import { registrarRevisionFormulacion } from "../data/registrar-revision-formulacion";
import { formulacionEnProceso, formulacionVencida, limiteVencimiento } from "../domain/estados";

/** Crea la formulación y la encola. Si no se puede encolar, la deja fallida. */
export async function lanzarFormulacion(valores: { proyectoId: string; iniciadaPor: string; indicaciones: string | null; basadaEn: string | null }) {
  const formulacion = await crearFormulacion(valores);
  if (!formulacion) throw new Error("Hugo ya está redactando el documento de este proyecto");
  try {
    await inngest.send(formulacionSolicitada.create({ formulacionId: formulacion.id, proyectoId: valores.proyectoId }));
  } catch (err) {
    await marcarFormulacionFallida({
      formulacionId: formulacion.id,
      error: err instanceof Error ? err.message : "No se pudo encolar la formulación",
    });
    throw err;
  }
  return formulacion;
}

/** Detiene una formulación en proceso. Devuelve false si ya había terminado. */
export async function detenerFormulacionDe(formulacionId: string): Promise<boolean> {
  if (!(await marcarFormulacionFallida({ formulacionId, error: DETENIDO_POR_EL_EQUIPO }))) return false;
  // Si no se puede avisar, la corrida se detiene sola al ver que ya no está en proceso.
  await inngest
    .send(formulacionCancelada.create({ formulacionId }))
    .catch((err: unknown) => console.warn("formulación: no se pudo avisar a Inngest que se canceló:", err));
  return true;
}

/**
 * Por qué no se puede redactar ahora, o null si se puede. Una formulación que
 * dejó de avanzar hace más de una hora no cuenta: `redactarDocumento` la da por vencida.
 */
export async function motivoParaNoRedactar(proyectoId: string): Promise<string | null> {
  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) return "Proyecto no encontrado";
  if (estado !== "en_formulacion") return "Solo se redacta el documento de un proyecto en formulación";
  const ultima = await obtenerUltimaFormulacion(proyectoId);
  if (ultima && formulacionEnProceso(ultima.estado) && !formulacionVencida(ultima)) {
    return "Hugo ya está redactando el documento de este proyecto";
  }
  return null;
}

/**
 * Redacta el documento técnico. Si ya hay uno, el nuevo parte de él. Si el
 * último espera revisión, queda con ajustes pedidos (las indicaciones son el
 * comentario) antes de lanzar el nuevo, como al pedir ajustes desde la revisión.
 */
export async function redactarDocumento({
  proyectoId,
  iniciadaPor,
  indicaciones,
}: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
}) {
  const motivo = await motivoParaNoRedactar(proyectoId);
  if (motivo) throw new Error(motivo);

  const ultima = await obtenerUltimaFormulacion(proyectoId);
  if (ultima && formulacionEnProceso(ultima.estado)) {
    // Una corrida cancelada o perdida en Inngest deja la formulación en proceso y el índice
    // único no dejaría lanzar otra: si no avanza hace rato, se da por vencida.
    const vencida = await marcarFormulacionFallida({
      formulacionId: ultima.id,
      error: "Hugo dejó de avanzar y se dio por vencida.",
      sinAvanzarDesde: limiteVencimiento(),
    });
    if (!vencida) throw new Error("Hugo ya está redactando el documento de este proyecto");
  }
  if (ultima?.estado === "esperando_revision") {
    await registrarRevisionFormulacion({
      formulacionId: ultima.id,
      aprobada: false,
      comentario: indicaciones ?? "Pidió otra versión desde el chat.",
      revisorId: iniciadaPor,
    });
  }

  // Una que se detuvo o falló no dejó documento: se parte del mismo del que ella partía, para no perder lo ya redactado.
  return lanzarFormulacion({ proyectoId, iniciadaPor, indicaciones, basadaEn: ultima?.documento ? ultima.id : (ultima?.basadaEn ?? null) });
}
