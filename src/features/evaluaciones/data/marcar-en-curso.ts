import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";

export async function marcarEnCurso({ evaluacionId, proyectoId }: { evaluacionId: string; proyectoId: string }) {
  await db.transaction(async (tx) => {
    await tx.update(evaluaciones).set({ estado: "en_curso" }).where(eq(evaluaciones.id, evaluacionId));
    await tx.update(proyectos).set({ estado: "en_evaluacion" }).where(eq(proyectos.id, proyectoId));
  });
}
