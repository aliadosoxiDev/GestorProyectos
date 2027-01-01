import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, type EstadoEvaluacion } from "@/db/schema";

/** El proyecto de la evaluación si espera revisión, o null si no. */
export async function estaEsperandoRevision(evaluacionId: string): Promise<{ proyectoId: string } | null> {
  const fila = await db.query.evaluaciones.findFirst({
    where: and(eq(evaluaciones.id, evaluacionId), eq(evaluaciones.estado, "esperando_revision")),
    columns: { proyectoId: true },
  });
  return fila ?? null;
}

/** Estado actual y proyecto de una evaluación, o null si no existe. */
export async function estadoEvaluacionDe(
  evaluacionId: string,
): Promise<{ proyectoId: string; estado: EstadoEvaluacion } | null> {
  const fila = await db.query.evaluaciones.findFirst({
    where: eq(evaluaciones.id, evaluacionId),
    columns: { proyectoId: true, estado: true },
  });
  return fila ?? null;
}
