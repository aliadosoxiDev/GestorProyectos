import "server-only";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat, documentos } from "@/db/schema";

/** Un archivo ya enviado en un chat del proyecto, o null. */
export async function obtenerAdjunto(proyectoId: string, id: string) {
  const [fila] = await db
    .select({
      id: adjuntosChat.id,
      nombre: adjuntosChat.nombre,
      storagePath: adjuntosChat.storagePath,
      mimeType: adjuntosChat.mimeType,
      tamanoBytes: adjuntosChat.tamanoBytes,
      sha256: adjuntosChat.sha256,
      enExpediente: documentos.nombre,
    })
    .from(adjuntosChat)
    .leftJoin(documentos, and(eq(documentos.id, adjuntosChat.documentoId), isNull(documentos.eliminadoEn)))
    .where(and(eq(adjuntosChat.id, id), eq(adjuntosChat.proyectoId, proyectoId), isNotNull(adjuntosChat.mensajeId)));
  return fila ?? null;
}
