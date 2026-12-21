import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Deja en cola un formato puntual del proyecto para volver a llenarlo sin tocar
 * los demás. Conserva su documento actual hasta que el nuevo lo reemplace.
 */
export async function encolarFormato({
  proyectoId,
  formato,
  ideacionId,
}: {
  proyectoId: string;
  formato: string;
  ideacionId: string;
}) {
  const [fila] = await db
    .update(formatosLlenados)
    .set({
      ideacionId,
      estado: "pendiente",
      error: null,
      finalizadoEn: null,
      updatedAt: sql`now()`,
    })
    .where(and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.formato, formato)))
    .returning({ formato: formatosLlenados.formato });
  return fila ?? null;
}
