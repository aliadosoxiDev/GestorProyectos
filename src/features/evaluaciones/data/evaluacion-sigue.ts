import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_EVALUACION_EN_PROCESO, evaluaciones } from "@/db/schema";

/** Si la evaluación sigue en proceso: nadie la detuvo ni se dio por vencida. */
export async function evaluacionSigue(evaluacionId: string) {
  const filas = await db
    .select({ id: evaluaciones.id })
    .from(evaluaciones)
    .where(and(eq(evaluaciones.id, evaluacionId), inArray(evaluaciones.estado, [...ESTADOS_EVALUACION_EN_PROCESO])));
  return filas.length > 0;
}
