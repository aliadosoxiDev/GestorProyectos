import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_IDEACION_TRABAJANDO, ideaciones, type PreguntaIdea } from "@/db/schema";

/**
 * Hugo preguntó antes de armar el perfil: la ideación espera las respuestas
 * del equipo. Devuelve false si la ideación ya no está trabajando.
 */
export async function guardarPreguntasIdea({ ideacionId, preguntas }: { ideacionId: string; preguntas: PreguntaIdea[] }) {
  const guardadas = await db
    .update(ideaciones)
    .set({ estado: "esperando_respuestas", preguntas })
    .where(and(eq(ideaciones.id, ideacionId), inArray(ideaciones.estado, [...ESTADOS_IDEACION_TRABAJANDO])))
    .returning({ id: ideaciones.id });
  return guardadas.length > 0;
}
