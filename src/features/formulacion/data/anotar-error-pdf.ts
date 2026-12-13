import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/**
 * Anota por qué no se pudo volver a armar el PDF de una edición en su sitio, o
 * lo borra (null) al reintentar. Solo si esa sigue siendo la última edición:
 * si llegó otra, su PDF ya está en camino.
 */
export async function anotarErrorPdf({ formulacionId, edicion, error }: { formulacionId: string; edicion: number; error: string | null }) {
  await db
    .update(formulaciones)
    .set({ errorPdf: error })
    .where(and(eq(formulaciones.id, formulacionId), eq(formulaciones.edicionesDocumento, edicion)));
}
