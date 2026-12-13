import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajesFase } from "@/db/schema";

/**
 * El último mensaje de un hilo de fase, o undefined si no tiene. Mientras sea
 * el del equipo que Hugo contesta, la respuesta sigue esperándose.
 */
export async function obtenerUltimoMensajeFase(hiloId: string) {
  const [ultimo] = await db
    .select({ id: mensajesFase.id, de: mensajesFase.de, en: mensajesFase.createdAt })
    .from(mensajesFase)
    .where(eq(mensajesFase.hiloId, hiloId))
    .orderBy(desc(mensajesFase.createdAt), desc(mensajesFase.id))
    .limit(1);
  return ultimo;
}
