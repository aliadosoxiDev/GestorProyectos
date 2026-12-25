import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_EVALUACION_EN_PROCESO, evaluaciones, proyectos } from "@/db/schema";

/**
 * La evaluación falló definitivamente, la detuvieron o se dio por vencida: se
 * guarda el error y el proyecto vuelve al expediente, si había alcanzado a
 * pasar a evaluación. Solo toca una evaluación en proceso. Con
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
    await tx
      .update(proyectos)
      .set({ estado: "expediente" })
      .where(and(eq(proyectos.id, marcada.proyectoId), eq(proyectos.estado, "en_evaluacion")));
    return true;
  });
}
