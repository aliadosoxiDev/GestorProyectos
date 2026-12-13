import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajesHilo } from "@/db/schema";
import { filaAMensaje } from "@/features/conversaciones/mensajes-hilo";

/** Lo que se habló sobre una versión de la idea en todos los hilos, del mensaje más antiguo al más reciente. */
export async function listarMensajesIdeacion(ideacionId: string) {
  const filas = await db
    .select()
    .from(mensajesHilo)
    .where(eq(mensajesHilo.ideacionId, ideacionId))
    .orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id));
  return filas.map(filaAMensaje);
}
