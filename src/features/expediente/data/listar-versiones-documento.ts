import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";

/** Historial de versiones de un documento del proyecto, la más reciente primero. Vacío si no es del proyecto. */
export async function listarVersionesDocumento(proyectoId: string, documentoId: string) {
  return db
    .select({
      id: versionesDocumento.id,
      numero: versionesDocumento.numero,
      tamanoBytes: versionesDocumento.tamanoBytes,
      mimeType: versionesDocumento.mimeType,
      createdAt: versionesDocumento.createdAt,
      actual: sql<boolean>`${documentos.versionActualId} = ${versionesDocumento.id}`,
    })
    .from(versionesDocumento)
    .innerJoin(documentos, eq(documentos.id, versionesDocumento.documentoId))
    .where(and(eq(documentos.id, documentoId), eq(documentos.proyectoId, proyectoId)))
    .orderBy(desc(versionesDocumento.numero));
}
