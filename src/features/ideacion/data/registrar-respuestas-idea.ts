import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type RespuestaIdea } from "@/db/schema";

/**
 * Suma las respuestas del equipo a sus decisiones y devuelve la ideación al
 * ideador. Solo cambia una ideación que espera respuestas: si dos personas
 * responden a la vez, cuenta la primera. Devuelve si se registró.
 */
export async function registrarRespuestasIdea({ ideacionId, respuestas }: { ideacionId: string; respuestas: RespuestaIdea[] }) {
  const filas = await db
    .update(ideaciones)
    .set({
      estado: "ideando",
      respuestas: sql`${ideaciones.respuestas} || ${JSON.stringify(respuestas)}::jsonb`,
    })
    .where(and(eq(ideaciones.id, ideacionId), eq(ideaciones.estado, "esperando_respuestas")))
    .returning({ id: ideaciones.id });
  return filas.length > 0;
}
