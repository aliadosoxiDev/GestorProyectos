import "server-only";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { motivoPorEstimados } from "@/features/presupuesto/domain/estimados";
import { inngest } from "@/inngest/client";
import { evaluacionRevisada } from "@/inngest/events";
import { estaEsperandoRevision } from "../data/esta-esperando-revision";

/**
 * Por qué no se puede aprobar (o rechazar) la evaluación, o null si se puede.
 * Con `proyectoId`, la evaluación además tiene que ser de ese proyecto.
 */
export async function motivoParaNoRevisarEvaluacion({
  evaluacionId,
  aprobada,
  proyectoId,
}: {
  evaluacionId: string;
  aprobada: boolean;
  proyectoId?: string;
}): Promise<string | null> {
  const enRevision = await estaEsperandoRevision(evaluacionId);
  if (!enRevision || (proyectoId && enRevision.proyectoId !== proyectoId)) return "La evaluación no está esperando revisión.";
  // Aprobar pasa a Formulación, que toma el total del presupuesto: no con estimados de Hugo sin confirmar.
  if (aprobada) return motivoPorEstimados((await obtenerPresupuesto(enRevision.proyectoId))?.presupuesto, "pasar a Formulación");
  return null;
}

/**
 * Registra la decisión de una persona sobre la evaluación: desde el botón del
 * panel o confirmando la propuesta de Hugo en el hilo. Devuelve el motivo si
 * no se pudo. El flujo de Inngest está pausado esperando este evento.
 */
export async function revisarEvaluacionDe(datos: {
  evaluacionId: string;
  aprobada: boolean;
  comentario: string | null;
  revisorId: string;
  proyectoId?: string;
}): Promise<string | null> {
  const motivo = await motivoParaNoRevisarEvaluacion(datos);
  if (motivo) return motivo;
  const { evaluacionId, aprobada, comentario, revisorId } = datos;
  await inngest.send(evaluacionRevisada.create({ evaluacionId, aprobada, comentario, revisorId }));
  return null;
}
