import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_EVALUACION_EN_PROCESO, evaluaciones } from "@/db/schema";

/** Deja constancia de que la corrida sigue viva, para no darla por vencida. Una que ya no está en proceso no cambia. */
export async function avanzarEvaluacion(evaluacionId: string) {
  await db
    .update(evaluaciones)
    .set({ updatedAt: new Date() })
    .where(and(eq(evaluaciones.id, evaluacionId), inArray(evaluaciones.estado, [...ESTADOS_EVALUACION_EN_PROCESO])));
}
