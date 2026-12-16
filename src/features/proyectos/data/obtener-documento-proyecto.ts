import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";

/**
 * Un documento del proyecto con el archivo de la versión pedida, o de la
 * actual si no se pide ninguna. Sirve también para documentos eliminados: una
 * evaluación abre la versión que leyó. Null si el documento no es del proyecto
 * o la versión no es del documento.
 */
export async function obtenerDocumentoProyecto(proyectoId: string, documentoId: string, versionId?: string) {
  const [fila] = await db
    .select({
      id: documentos.id,
      proyectoId: documentos.proyectoId,
      nombre: documentos.nombre,
      versionId: versionesDocumento.id,
      numero: versionesDocumento.numero,
      mimeType: versionesDocumento.mimeType,
      storagePath: versionesDocumento.storagePath,
      tamanoBytes: versionesDocumento.tamanoBytes,
    })
    .from(documentos)
    .innerJoin(
      versionesDocumento,
      versionId
        ? and(eq(versionesDocumento.documentoId, documentos.id), eq(versionesDocumento.id, versionId))
        : eq(versionesDocumento.id, documentos.versionActualId),
    )
    .where(and(eq(documentos.id, documentoId), eq(documentos.proyectoId, proyectoId)));
  return fila ?? null;
}
