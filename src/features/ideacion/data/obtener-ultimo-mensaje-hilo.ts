import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajesHilo } from "@/db/schema";

/**
 * El último mensaje de un hilo (quién lo escribió y sobre qué versión de la
 * idea), o undefined si el hilo no tiene mensajes. Mientras sea el del equipo
 * que Hugo contesta, la respuesta sigue esperándose.
 */
export async function obtenerUltimoMensajeHilo(hiloId: string) {
  const [ultimo] = await db
    .select({ id: mensajesHilo.id, de: mensajesHilo.de, ideacionId: mensajesHilo.ideacionId, en: mensajesHilo.createdAt })
    .from(mensajesHilo)
    .where(eq(mensajesHilo.hiloId, hiloId))
    .orderBy(desc(mensajesHilo.createdAt), desc(mensajesHilo.id))
    .limit(1);
  return ultimo;
}
