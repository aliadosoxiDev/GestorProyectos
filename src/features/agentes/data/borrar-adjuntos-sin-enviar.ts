import "server-only";
import { and, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat } from "@/db/schema";

/** Quita los archivos que se subieron para un mensaje que nunca se envió, y devuelve sus rutas para borrarlos del almacén. */
export async function borrarAdjuntosSinEnviar(antesDe: Date): Promise<string[]> {
  const filas = await db
    .delete(adjuntosChat)
    .where(and(isNull(adjuntosChat.mensajeId), lt(adjuntosChat.createdAt, antesDe)))
    .returning({ storagePath: adjuntosChat.storagePath });
  return filas.map((f) => f.storagePath);
}
