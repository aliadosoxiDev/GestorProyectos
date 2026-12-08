import "server-only";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/**
 * Registra una formulación nueva. Devuelve null si el proyecto ya tiene una en
 * proceso: el índice `formulaciones_una_en_proceso_uq` no deja crear otra.
 */
export async function crearFormulacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
}) {
  const [formulacion] = await db
    .insert(formulaciones)
    .values(valores)
    .onConflictDoNothing()
    .returning({ id: formulaciones.id });
  return formulacion ?? null;
}
