import "server-only";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { inngest } from "@/inngest/client";
import { evaluacionSolicitada } from "@/inngest/events";
import { crearEvaluacion } from "../data/crear-evaluacion";
import { obtenerInsumos } from "../data/obtener-insumos";
import { obtenerUltimaEvaluacion } from "../data/obtener-ultima-evaluacion";
import { evaluacionEnProceso } from "../domain/estados";
import { huellaEvaluacion } from "./huella";

/** Estados de una evaluación que dejó un resultado. */
const TERMINADA = new Set(["esperando_revision", "aprobada", "rechazada"]);

/**
 * Por qué no se puede evaluar el proyecto ahora, o null si se puede. Lo usan
 * el botón de la página y Hugo desde el hilo antes de lanzarla.
 */
export async function motivoParaNoEvaluar(proyectoId: string): Promise<string | null> {
  const proyecto = await obtenerClasificacion(proyectoId);
  if (!proyecto) return "Proyecto no encontrado";
  if (proyecto.estado === "ideacion" || !catalogoDe(proyecto) || !proyecto.entidad) {
    return "El proyecto está en ideación: pásalo a estructuración y completa la clasificación normativa antes de evaluarlo.";
  }
  const ultima = await obtenerUltimaEvaluacion(proyectoId);
  if (ultima && evaluacionEnProceso(ultima.estado)) return "Hugo ya está evaluando el expediente de este proyecto.";
  return null;
}

/**
 * Fecha de la última evaluación si nada de lo que lee el agente cambió desde
 * entonces (misma huella), o null. El modelo no da siempre el mismo veredicto:
 * repetir una evaluación sin cambios solo movería el resultado por azar. Si no
 * se puede calcular la huella (el worker local no responde, por ejemplo), null.
 */
export async function evaluacionSinCambios(proyectoId: string): Promise<Date | null> {
  const ultima = await obtenerUltimaEvaluacion(proyectoId);
  if (!ultima?.huella || !TERMINADA.has(ultima.estado)) return null;
  const insumos = await obtenerInsumos(proyectoId);
  const huella = insumos ? await huellaEvaluacion(insumos).catch(() => null) : null;
  return huella === ultima.huella ? ultima.createdAt : null;
}

/** Crea la evaluación y la encola en Inngest. Quien llama ya revisó `motivoParaNoEvaluar`. */
export async function lanzarEvaluacion({ proyectoId, iniciadaPor }: { proyectoId: string; iniciadaPor: string }) {
  const evaluacion = await crearEvaluacion({ proyectoId, iniciadaPor });
  await inngest.send(evaluacionSolicitada.create({ evaluacionId: evaluacion.id, proyectoId }));
  return evaluacion;
}
