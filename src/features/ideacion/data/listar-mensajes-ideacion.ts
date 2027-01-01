import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { mensajesFase, mensajesHilo } from "@/db/schema";
import { filaAMensaje, mensajeComunAIdea } from "@/features/ideacion/mensajes-hilo";

/**
 * Lo que se habló sobre una versión de la idea en todos los hilos, del mensaje
 * más antiguo al más reciente, esté en la tabla de antes o en la común.
 */
export async function listarMensajesIdeacion(ideacionId: string) {
  const [deAntes, comunes] = await Promise.all([
    db.select().from(mensajesHilo).where(eq(mensajesHilo.ideacionId, ideacionId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
    db.select(mensajeParaChat).from(mensajesFase).where(eq(mensajesFase.ideacionId, ideacionId)).orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id)),
  ]);
  return [
    ...deAntes.map(filaAMensaje),
    ...comunes.map(({ datos, createdAt, ideacionId: version, ...fila }) =>
      mensajeComunAIdea({ ...datos, ...fila, ideacionId: version, en: createdAt.toISOString() }),
    ),
  ].sort((a, b) => a.en.localeCompare(b.en));
}
