import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";

/** La evaluación falló definitivamente: se guarda el error y el proyecto vuelve a borrador. */
export async function marcarFallida({
  evaluacionId,
  proyectoId,
  error,
}: {
  evaluacionId: string;
  proyectoId: string;
  error: string;
}) {
  await db.transaction(async (tx) => {
    await tx
      .update(evaluaciones)
      .set({ estado: "fallida", error, finalizadaEn: new Date() })
      .where(eq(evaluaciones.id, evaluacionId));
    await tx.update(proyectos).set({ estado: "borrador" }).where(eq(proyectos.id, proyectoId));
  });
}
