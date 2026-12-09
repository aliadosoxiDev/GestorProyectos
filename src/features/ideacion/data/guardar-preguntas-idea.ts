import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type PreguntaIdea } from "@/db/schema";

/** Hugo preguntó antes de armar el perfil: la ideación espera las respuestas del equipo. */
export async function guardarPreguntasIdea({ ideacionId, preguntas }: { ideacionId: string; preguntas: PreguntaIdea[] }) {
  await db.update(ideaciones).set({ estado: "esperando_respuestas", preguntas }).where(eq(ideaciones.id, ideacionId));
}
