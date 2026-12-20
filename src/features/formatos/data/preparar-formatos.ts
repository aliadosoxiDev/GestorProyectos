import "server-only";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Deja en pendiente los formatos que se van a llenar con la idea. Si un
 * formato ya se había llenado, conserva su documento hasta que el nuevo lo
 * reemplace. Los que ya no aplican (cambió la modalidad, la línea o la regla
 * del catálogo) salen de la lista. Su documento sigue en el expediente, como
 * cualquier archivo, para que nadie pierda lo que editó.
 */
export async function prepararFormatos({ proyectoId, ideacionId, formatos }: { proyectoId: string; ideacionId: string; formatos: string[] }) {
  await db.transaction(async (tx) => {
    await tx.delete(formatosLlenados).where(and(
      eq(formatosLlenados.proyectoId, proyectoId),
      formatos.length ? notInArray(formatosLlenados.formato, formatos) : undefined,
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
