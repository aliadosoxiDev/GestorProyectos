import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, type LineaInversion } from "@/db/schema";

/**
 * Guarda lo que el equipo escribió en los criterios de una línea. Con
 * `revision` 0 los crea (la línea no tenía). Devuelve false si alguien los
 * cambió antes: la revisión ya no es la que se editó.
 */
export async function editarCriterios({
  linea,
  revision,
  contenido,
  actualizadoPor,
}: {
  linea: LineaInversion;
  revision: number;
  contenido: string;
  actualizadoPor: string;
}) {
  const filas =
    revision === 0
      ? await db
          .insert(criteriosLinea)
          .values({ linea, contenido, actualizadoPor })
          .onConflictDoNothing()
          .returning({ linea: criteriosLinea.linea })
      : await db
          .update(criteriosLinea)
          .set({ contenido, actualizadoPor, revision: revision + 1 })
          .where(and(eq(criteriosLinea.linea, linea), eq(criteriosLinea.revision, revision)))
          .returning({ linea: criteriosLinea.linea });
  return filas.length > 0;
}
