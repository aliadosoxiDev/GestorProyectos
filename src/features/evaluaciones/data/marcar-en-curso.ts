import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_EVALUACION_EN_PROCESO, evaluaciones, proyectos } from "@/db/schema";

/** El agente empezó. Devuelve false, sin tocar nada, si la evaluación ya no está en proceso (la detuvieron en la cola). */
export async function marcarEnCurso({ evaluacionId, proyectoId }: { evaluacionId: string; proyectoId: string }) {
  return db.transaction(async (tx) => {
    const marcadas = await tx
      .update(evaluaciones)
      .set({ estado: "en_curso" })
      .where(and(eq(evaluaciones.id, evaluacionId), inArray(evaluaciones.estado, [...ESTADOS_EVALUACION_EN_PROCESO])))
      .returning({ id: evaluaciones.id });
    if (marcadas.length === 0) return false;
    await tx.update(proyectos).set({ estado: "en_evaluacion" }).where(eq(proyectos.id, proyectoId));
    return true;
  });
}
