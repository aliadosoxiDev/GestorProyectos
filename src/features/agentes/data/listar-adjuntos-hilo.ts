import "server-only";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { adjuntosChat, documentos, versionesDocumento } from "@/db/schema";
import type { AdjuntoDelHilo } from "../domain/adjuntos";

/** Los archivos enviados en un chat, del más antiguo al más reciente, con el texto que tengan guardado. */
export async function listarAdjuntosHilo(hiloId: string): Promise<AdjuntoDelHilo[]> {
  const filas = await db
    .select({
      id: adjuntosChat.id,
      mensajeId: adjuntosChat.mensajeId,
      nombre: adjuntosChat.nombre,
      enExpediente: documentos.nombre,
      huellaExpediente: versionesDocumento.sha256,
      storagePath: adjuntosChat.storagePath,
      mimeType: adjuntosChat.mimeType,
      tamanoBytes: adjuntosChat.tamanoBytes,
      sha256: adjuntosChat.sha256,
      createdAt: adjuntosChat.createdAt,
      estado: adjuntosChat.estado,
      paginas: adjuntosChat.paginas,
      texto: adjuntosChat.texto,
    })
    .from(adjuntosChat)
    .leftJoin(documentos, and(eq(documentos.id, adjuntosChat.documentoId), isNull(documentos.eliminadoEn)))
    .leftJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
    .where(and(eq(adjuntosChat.hiloId, hiloId), isNotNull(adjuntosChat.mensajeId)))
    .orderBy(asc(adjuntosChat.createdAt), asc(adjuntosChat.id));
  return filas.flatMap(({ mensajeId, huellaExpediente, ...a }) =>
    mensajeId ? [{ ...a, mensajeId, igualAlExpediente: a.sha256 !== null && a.sha256 === huellaExpediente }] : [],
  );
}
