import "server-only";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { ESTADOS_EVALUACION_EN_PROCESO, evaluaciones, proyectos, type EstadoEvaluacion, type EstadoProyecto } from "@/db/schema";

/** La etapa del proyecto según la evaluación que queda vigente. Con las demás, el expediente. */
const ETAPA_POR_EVALUACION: Partial<Record<EstadoEvaluacion, EstadoProyecto>> = {
  esperando_revision: "en_revision",
  aprobada: "en_formulacion",
};

/**
 * La evaluación falló definitivamente, la detuvieron o se dio por vencida: se
 * guarda el error y el proyecto sale de evaluación, si había alcanzado a pasar.
 * Vuelve al expediente, salvo que la hayan detenido y antes hubiera otra
 * vigente: entonces vuelve a la etapa de esa. Solo toca una evaluación en proceso. Con
 * `sinAvanzarDesde`, solo si no avanzó desde entonces. Devuelve si la marcó.
 */
export async function marcarFallida({
  evaluacionId,
  error,
  sinAvanzarDesde,
}: {
  evaluacionId: string;
  error: string;
  sinAvanzarDesde?: Date;
}) {
  return db.transaction(async (tx) => {
    const [marcada] = await tx
      .update(evaluaciones)
      .set({ estado: "fallida", error, finalizadaEn: new Date() })
      .where(
        and(
          eq(evaluaciones.id, evaluacionId),
          inArray(evaluaciones.estado, [...ESTADOS_EVALUACION_EN_PROCESO]),
          sinAvanzarDesde && lt(evaluaciones.updatedAt, sinAvanzarDesde),
        ),
      )
      .returning({ proyectoId: evaluaciones.proyectoId });
    if (!marcada) return false;
    const [vigente] = await tx
      .select({ estado: evaluaciones.estado })
      .from(evaluaciones)
      .where(eq(evaluaciones.proyectoId, marcada.proyectoId))
      .orderBy(detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt))
      .limit(1);
    await tx
      .update(proyectos)
      .set({ estado: ETAPA_POR_EVALUACION[vigente.estado] ?? "expediente" })
      .where(and(eq(proyectos.id, marcada.proyectoId), eq(proyectos.estado, "en_evaluacion")));
    return true;
  });
}
