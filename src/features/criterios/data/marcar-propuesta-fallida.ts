import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios } from "@/db/schema";

/** Devuelve false si Hugo ya no la estaba leyendo. */
export async function marcarPropuestaFallida(id: string, error: string) {
  const filas = await db
    .update(propuestasCriterios)
    .set({ estado: "fallida", error: error.slice(0, 2000) })
    .where(and(eq(propuestasCriterios.id, id), eq(propuestasCriterios.estado, "en_curso")))
    .returning({ id: propuestasCriterios.id });
  return filas.length > 0;
}
