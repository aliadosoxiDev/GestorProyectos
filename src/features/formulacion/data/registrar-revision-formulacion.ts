import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, proyectos } from "@/db/schema";

/**
 * Registra la decisión de una persona sobre el documento técnico. Solo cambia
 * una formulación que espera revisión: si dos personas deciden a la vez,
 * cuenta la primera. Aprobarla deja el proyecto listo para radicar si sigue en
 * formulación. Devuelve si se registró.
 */
export async function registrarRevisionFormulacion({
  formulacionId,
  aprobada,
  comentario,
  revisorId,
}: {
  formulacionId: string;
  aprobada: boolean;
  comentario: string | null;
  revisorId: string;
}) {
  const ahora = new Date();
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .update(formulaciones)
      .set({
        estado: aprobada ? "aprobada" : "rechazada",
        revisadaPor: revisorId,
        revisadaEn: ahora,
        comentarioRevision: comentario,
        finalizadaEn: ahora,
      })
      .where(and(eq(formulaciones.id, formulacionId), eq(formulaciones.estado, "esperando_revision")))
      .returning({ proyectoId: formulaciones.proyectoId });
    if (!fila) return false;

    if (aprobada) {
      await tx
        .update(proyectos)
        .set({ estado: "listo" })
        .where(and(eq(proyectos.id, fila.proyectoId), eq(proyectos.estado, "en_formulacion")));
    }
    return true;
  });
}
