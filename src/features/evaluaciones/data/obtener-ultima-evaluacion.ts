import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones } from "@/db/schema";

/** Estado, huella y fechas de la última evaluación del proyecto, o null si no tiene. */
export async function obtenerUltimaEvaluacion(proyectoId: string) {
  const fila = await db.query.evaluaciones.findFirst({
    where: eq(evaluaciones.proyectoId, proyectoId),
    orderBy: [desc(evaluaciones.createdAt)],
    columns: { id: true, estado: true, huella: true, createdAt: true, updatedAt: true },
  });
  return fila ?? null;
}
