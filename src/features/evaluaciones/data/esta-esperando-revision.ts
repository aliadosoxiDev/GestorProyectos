import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones } from "@/db/schema";

export async function estaEsperandoRevision(evaluacionId: string) {
  const fila = await db.query.evaluaciones.findFirst({
    where: and(eq(evaluaciones.id, evaluacionId), eq(evaluaciones.estado, "esperando_revision")),
    columns: { id: true },
  });
  return Boolean(fila);
}
