import "server-only";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios, type LineaInversion } from "@/db/schema";

/**
 * Cierra las lecturas de una línea que se perdieron: siguen en curso y se
 * pidieron antes de `limite`. Sin esto bloquearían la línea. Devuelve sus ids.
 */
export async function vencerPropuestas(linea: LineaInversion, limite: Date) {
  const filas = await db
    .update(propuestasCriterios)
    .set({ estado: "fallida", error: "Hugo no terminó de leerlo a tiempo." })
    .where(and(eq(propuestasCriterios.linea, linea), eq(propuestasCriterios.estado, "en_curso"), lt(propuestasCriterios.createdAt, limite)))
    .returning({ id: propuestasCriterios.id });
  return filas.map((f) => f.id);
}
