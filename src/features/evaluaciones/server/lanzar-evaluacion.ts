import "server-only";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { hayCambiosSinCopiar } from "@/features/expediente/server/sincronizar-drive";
import { inngest } from "@/inngest/client";
import { evaluacionCancelada, evaluacionSolicitada } from "@/inngest/events";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { crearEvaluacion } from "../data/crear-evaluacion";
import { marcarFallida } from "../data/marcar-fallida";
import { obtenerInsumos } from "../data/obtener-insumos";
import { obtenerUltimaEvaluacion } from "../data/obtener-ultima-evaluacion";
import { evaluacionEnProceso, evaluacionVencida, limiteVencimiento } from "../domain/estados";
import { huellaEvaluacion } from "./huella";

/** Estados de una evaluación que dejó un resultado. */
const TERMINADA = new Set(["esperando_revision", "aprobada", "rechazada"]);

/**
 * Por qué no se puede evaluar el proyecto ahora, o null si se puede. Lo usan
 * el botón de la página y Hugo desde el hilo antes de lanzarla. Una que dejó de
 * avanzar hace más de una hora no cuenta: `lanzarEvaluacion` la da por vencida.
 */
export async function motivoParaNoEvaluar(proyectoId: string): Promise<string | null> {
  const proyecto = await obtenerClasificacion(proyectoId);
  if (!proyecto) return "Proyecto no encontrado";
  if (proyecto.estado === "ideacion" || !catalogoDe(proyecto) || !proyecto.entidad) {
    return "El proyecto está en ideación: pásalo a estructuración y completa la clasificación normativa antes de evaluarlo.";
  }
  const ultima = await obtenerUltimaEvaluacion(proyectoId);
  if (ultima && evaluacionEnProceso(ultima.estado) && !evaluacionVencida(ultima)) return "Hugo ya está evaluando el expediente de este proyecto.";
  return null;
}

/**
 * Fecha de la última evaluación si nada de lo que lee el agente cambió desde
 * entonces (misma huella), o null. El modelo no da siempre el mismo veredicto:
 * repetir una evaluación sin cambios solo movería el resultado por azar. Si no
 * se puede calcular la huella (el worker local no responde, por ejemplo), null.
 * También null si la carpeta de Drive tiene cambios sin copiar: la evaluación
 * empieza por traerlos.
 */
export async function evaluacionSinCambios(proyectoId: string): Promise<Date | null> {
  const ultima = await obtenerUltimaEvaluacion(proyectoId);
  if (!ultima?.huella || !TERMINADA.has(ultima.estado)) return null;
  const insumos = await obtenerInsumos(proyectoId);
  const huella = insumos ? await huellaEvaluacion(insumos).catch(() => null) : null;
  if (huella !== ultima.huella) return null;
  return (await hayCambiosSinCopiar(proyectoId)) ? null : ultima.createdAt;
}

/** Cancela la corrida en Inngest. Si no se puede avisar, la corrida se detiene sola al ver que ya no está en proceso. */
async function avisarCancelada(evaluacionId: string) {
  await inngest
    .send(evaluacionCancelada.create({ evaluacionId }))
    .catch((err: unknown) => console.warn("evaluación: no se pudo avisar a Inngest que se canceló:", err));
}

/** Detiene una evaluación en proceso. Devuelve false si ya había terminado. */
export async function detenerEvaluacionDe(evaluacionId: string): Promise<boolean> {
  if (!(await marcarFallida({ evaluacionId, error: DETENIDO_POR_EL_EQUIPO }))) return false;
  await avisarCancelada(evaluacionId);
  return true;
}

/** Crea la evaluación y la encola en Inngest. Quien llama ya revisó `motivoParaNoEvaluar`. */
export async function lanzarEvaluacion({ proyectoId, iniciadaPor }: { proyectoId: string; iniciadaPor: string }) {
  const ultima = await obtenerUltimaEvaluacion(proyectoId);
  if (ultima && evaluacionEnProceso(ultima.estado)) {
    const vencida = await marcarFallida({
      evaluacionId: ultima.id,
      error: "Hugo dejó de avanzar y se dio por vencida.",
      sinAvanzarDesde: limiteVencimiento(),
    });
    if (!vencida) throw new Error("Hugo ya está evaluando el expediente de este proyecto.");
    await avisarCancelada(ultima.id);
  }
  const evaluacion = await crearEvaluacion({ proyectoId, iniciadaPor });
  if (!evaluacion) throw new Error("Hugo ya está evaluando el expediente de este proyecto.");
  try {
    await inngest.send(evaluacionSolicitada.create({ evaluacionId: evaluacion.id, proyectoId }));
  } catch (err) {
    await marcarFallida({ evaluacionId: evaluacion.id, error: "No se pudo pedir la evaluación a Hugo." });
    throw err;
  }
  return evaluacion;
}
