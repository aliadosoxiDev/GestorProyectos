import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { mensajesFase, mensajesHilo } from "@/db/schema";
import { filaAMensaje, mensajeDeOtraEtapa } from "@/features/ideacion/mensajes-hilo";

/**
 * Lo que se habló en un hilo, del más antiguo al más reciente, para contestar
 * en Ideación. Incluye lo escrito en otra etapa si el proyecto avanzó y volvió.
 */
export async function listarHistorialHilo(hiloId: string, ideacionId: string | null) {
  const [deIdea, deFase] = await Promise.all([
    db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
    db.select(mensajeParaChat).from(mensajesFase).where(eq(mensajesFase.hiloId, hiloId)).orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id)),
  ]);
  const mensajes = [...deIdea.map(filaAMensaje), ...deFase.map((f) => mensajeDeOtraEtapa(f, ideacionId))];
  return mensajes.sort((a, b) => a.en.localeCompare(b.en));
}
