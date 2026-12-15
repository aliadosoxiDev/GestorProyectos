import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones } from "@/db/schema";

/** El proyecto de la evaluación si espera revisión, o null si no. */
export async function estaEsperandoRevision(evaluacionId: string): Promise<{ proyectoId: string } | null> {
  const fila = await db.query.evaluaciones.findFirst({
    where: and(eq(evaluaciones.id, evaluacionId), eq(evaluaciones.estado, "esperando_revision")),
    columns: { proyectoId: true },
  });
  return fila ?? null;
}
