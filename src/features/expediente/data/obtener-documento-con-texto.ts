import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

/** Documento del proyecto, en la versión pedida o la actual, junto con su texto extraído si ya existe. */
export async function obtenerDocumentoConTexto(proyectoId: string, documentoId: string, versionId?: string) {
  const [fila] = await db
    .select({
      id: documentos.id,
      nombre: documentos.nombre,
      versionId: versionesDocumento.id,
      mimeType: versionesDocumento.mimeType,
      storagePath: versionesDocumento.storagePath,
      texto: {
        version: textosDocumento.version,
        estado: textosDocumento.estado,
        paginas: textosDocumento.paginas,
        texto: textosDocumento.texto,
      },
    })
    .from(documentos)
    .innerJoin(
      versionesDocumento,
      versionId
        ? and(eq(versionesDocumento.documentoId, documentos.id), eq(versionesDocumento.id, versionId))
        : eq(versionesDocumento.id, documentos.versionActualId),
    )
    .leftJoin(textosDocumento, eq(textosDocumento.versionId, versionesDocumento.id))
    .where(and(eq(documentos.id, documentoId), eq(documentos.proyectoId, proyectoId)));
  return fila ?? null;
}
