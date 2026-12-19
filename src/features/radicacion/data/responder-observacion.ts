import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { observacionesRadicacion } from "@/db/schema";

/**
 * Guarda la respuesta del equipo a una observación sin responder, con la
 * foto del modelo que se tomó al responder. Devuelve false si ya estaba
 * respondida o no es del proyecto.
 */
export async function responderObservacion({
  proyectoId,
  observacionId,
  respuesta,
  versionModeloId,
  usuarioId,
}: {
  proyectoId: string;
  observacionId: string;
  respuesta: string;
  versionModeloId: string | null;
  usuarioId: string;
}): Promise<boolean> {
  const filas = await db
    .update(observacionesRadicacion)
    .set({ respuesta, respondidaPor: usuarioId, respondidaEn: new Date(), versionModeloId })
    .where(
      and(
        eq(observacionesRadicacion.id, observacionId),
        eq(observacionesRadicacion.proyectoId, proyectoId),
        isNull(observacionesRadicacion.respondidaEn),
      ),
    )
    .returning({ id: observacionesRadicacion.id });
  return filas.length > 0;
}
