import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";

/** Aprobada → el proyecto pasa a formulación. Rechazada → vuelve al expediente. */
export async function registrarRevision({
  evaluacionId,
  proyectoId,
  aprobada,
  comentario,
  revisorId,
}: {
  evaluacionId: string;
  proyectoId: string;
  aprobada: boolean;
  comentario: string | null;
  revisorId: string;
}) {
  const ahora = new Date();
  return db.transaction(async (tx) => {
    const [registrada] = await tx
      .update(evaluaciones)
      .set({
        estado: aprobada ? "aprobada" : "rechazada",
        revisadaPor: revisorId,
        revisadaEn: ahora,
        comentarioRevision: comentario,
        finalizadaEn: ahora,
      })
      .where(and(eq(evaluaciones.id, evaluacionId), eq(evaluaciones.proyectoId, proyectoId), eq(evaluaciones.estado, "esperando_revision")))
      .returning({ id: evaluaciones.id });
    if (!registrada) return false;
    await tx
      .update(proyectos)
      .set({ estado: aprobada ? "en_formulacion" : "expediente" })
      .where(eq(proyectos.id, proyectoId));
    return true;
  });
}
