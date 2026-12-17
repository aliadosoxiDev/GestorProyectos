import "server-only";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

/** Solo se consultan las versiones vigentes del proyecto que corresponden al paso. */
export async function textosLote(proyectoId: string, versiones: string[]) {
  return db.select({
    versionId: textosDocumento.versionId,
    nombre: documentos.nombre,
    mimeType: versionesDocumento.mimeType,
    texto: textosDocumento.texto,
  }).from(documentos)
    .innerJoin(textosDocumento, eq(documentos.versionActualId, textosDocumento.versionId))
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, textosDocumento.versionId))
    .where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn), inArray(textosDocumento.versionId, versiones)));
}
