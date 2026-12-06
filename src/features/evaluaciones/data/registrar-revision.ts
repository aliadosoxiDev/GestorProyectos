import "server-only";
import { eq } from "drizzle-orm";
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
  await db.transaction(async (tx) => {
    await tx
      .update(evaluaciones)
      .set({
        estado: aprobada ? "aprobada" : "rechazada",
        revisadaPor: revisorId,
        revisadaEn: ahora,
        comentarioRevision: comentario,
        finalizadaEn: ahora,
      })
      .where(eq(evaluaciones.id, evaluacionId));
    await tx
      .update(proyectos)
      .set({ estado: aprobada ? "en_formulacion" : "expediente" })
      .where(eq(proyectos.id, proyectoId));
  });
}
