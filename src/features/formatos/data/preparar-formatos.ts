import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Deja en pendiente los formatos que se van a llenar con la idea. Si un
 * formato ya se había llenado, conserva su documento hasta que el nuevo lo
 * reemplace.
 */
export async function prepararFormatos({ proyectoId, ideacionId, formatos }: { proyectoId: string; ideacionId: string; formatos: string[] }) {
  if (formatos.length === 0) return;
  await db
    .insert(formatosLlenados)
    .values(formatos.map((formato) => ({ proyectoId, formato, ideacionId })))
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
