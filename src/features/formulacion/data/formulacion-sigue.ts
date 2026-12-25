import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_FORMULACION_EN_PROCESO, formulaciones } from "@/db/schema";

/** Si la formulación sigue en proceso: nadie la detuvo ni se dio por vencida. */
export async function formulacionSigue(formulacionId: string) {
  const filas = await db
    .select({ id: formulaciones.id })
    .from(formulaciones)
    .where(and(eq(formulaciones.id, formulacionId), inArray(formulaciones.estado, [...ESTADOS_FORMULACION_EN_PROCESO])));
  return filas.length > 0;
}
