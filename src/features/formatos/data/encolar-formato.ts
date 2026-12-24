import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Deja en cola un formato puntual del proyecto sin tocar los demás: uno que se
 * vuelve a llenar o uno que se pide antes de su etapa. Conserva su documento
 * actual hasta que el nuevo lo reemplace. Quien llama comprueba que el formato
 * aplique al proyecto.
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
  await db
    .insert(formatosLlenados)
    .values({ proyectoId, formato, ideacionId })
    .onConflictDoUpdate({
      target: [formatosLlenados.proyectoId, formatosLlenados.formato],
      set: {
        ideacionId,
        estado: "pendiente",
        error: null,
        finalizadoEn: null,
        updatedAt: sql`now()`,
      },
    });
}
