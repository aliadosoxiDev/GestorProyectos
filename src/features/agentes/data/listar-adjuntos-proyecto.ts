import "server-only";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat, documentos } from "@/db/schema";
import type { AdjuntoDelMensaje } from "../domain/adjuntos";

/** Los archivos enviados en los chats del proyecto, para verlos bajo su mensaje. */
export async function listarAdjuntosProyecto(proyectoId: string): Promise<AdjuntoDelMensaje[]> {
  const filas = await db
    .select({ id: adjuntosChat.id, mensajeId: adjuntosChat.mensajeId, nombre: adjuntosChat.nombre, enExpediente: documentos.nombre })
    .from(adjuntosChat)
    .leftJoin(documentos, and(eq(documentos.id, adjuntosChat.documentoId), isNull(documentos.eliminadoEn)))
    .where(and(eq(adjuntosChat.proyectoId, proyectoId), isNotNull(adjuntosChat.mensajeId)))
    .orderBy(asc(adjuntosChat.createdAt), asc(adjuntosChat.id));
  return filas.flatMap(({ mensajeId, ...a }) => (mensajeId ? [{ ...a, mensajeId }] : []));
}
