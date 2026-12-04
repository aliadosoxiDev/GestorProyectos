import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { delAmbito } from "./ambito";

/** Conversaciones que muestra el historial. Las más antiguas siguen guardadas, pero no se listan. */
export const MAX_CONVERSACIONES_LISTADAS = 50;

/**
 * Las conversaciones de la persona en el proyecto (o las de cartera, con
 * `proyectoId` null), la más reciente primero, sin sus mensajes.
 */
export async function listarConversaciones(proyectoId: string | null, usuarioId: string) {
  return db
    .select({ id: conversaciones.id, titulo: conversaciones.titulo, updatedAt: conversaciones.updatedAt })
    .from(conversaciones)
    .where(and(delAmbito(proyectoId), eq(conversaciones.usuarioId, usuarioId)))
    .orderBy(desc(conversaciones.updatedAt))
    .limit(MAX_CONVERSACIONES_LISTADAS);
}
