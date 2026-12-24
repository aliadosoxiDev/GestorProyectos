import "server-only";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Deja en pendiente los formatos que se van a llenar con la idea. Si un
 * formato ya se había llenado, conserva su documento hasta que el nuevo lo
 * reemplace. Los que no están en `aplicables` (cambió la modalidad, la línea o
 * la regla del catálogo) salen de la lista. Uno que aplica y no se pide queda
 * como está. Su documento sigue en el expediente, como
 * cualquier archivo, para que nadie pierda lo que editó.
 */
export async function prepararFormatos({
  proyectoId,
  ideacionId,
  formatos,
  aplicables,
}: {
  proyectoId: string;
  ideacionId: string;
  formatos: string[];
  aplicables: string[];
}) {
  await db.transaction(async (tx) => {
    await tx.delete(formatosLlenados).where(and(
      eq(formatosLlenados.proyectoId, proyectoId),
      aplicables.length ? notInArray(formatosLlenados.formato, aplicables) : undefined,
    ));
    if (formatos.length === 0) return;
    await tx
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
  });
}
