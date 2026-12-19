import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/**
 * Cuenta como una edición del documento en revisión que cambiaron los datos
 * que muestra (el modelo MGA o el presupuesto): el dictamen y el PDF dejan de
 * ser de la edición vigente y no se puede aprobar hasta que se vuelvan a
 * armar. Solo si sigue en revisión y en la edición que se leyó. Devuelve si la marcó.
 */
export async function marcarDocumentoCambiado({ formulacionId, edicion }: { formulacionId: string; edicion: number }): Promise<boolean> {
  const filas = await db
    .update(formulaciones)
    .set({ edicionesDocumento: sql`${formulaciones.edicionesDocumento} + 1`, errorPdf: null })
    .where(
      and(eq(formulaciones.id, formulacionId), eq(formulaciones.estado, "esperando_revision"), eq(formulaciones.edicionesDocumento, edicion)),
    )
    .returning({ id: formulaciones.id });
  return filas.length > 0;
}
