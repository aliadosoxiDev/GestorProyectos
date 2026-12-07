import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/**
 * Registra la decisión de una persona sobre la idea. Solo cambia una idea que
 * espera revisión: si dos personas deciden a la vez, cuenta la primera.
 * Devuelve si se registró.
 */
export async function registrarRevisionIdea({
  ideacionId,
  aprobada,
  comentario,
  revisorId,
}: {
  ideacionId: string;
  aprobada: boolean;
  comentario: string | null;
  revisorId: string;
}) {
  const ahora = new Date();
  const filas = await db
    .update(ideaciones)
    .set({
      estado: aprobada ? "aprobada" : "rechazada",
      revisadaPor: revisorId,
      revisadaEn: ahora,
      comentarioRevision: comentario,
      finalizadaEn: ahora,
    })
    .where(and(eq(ideaciones.id, ideacionId), eq(ideaciones.estado, "esperando_revision")))
    .returning({ id: ideaciones.id });
  return filas.length > 0;
}
