import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { referenciaDeHuella } from "@/db/expediente";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

/** Solo versiones vigentes del proyecto, sin copias de la biblioteca. */
export function expedienteMga(proyectoId: string) {
  return db.select({
    documentoId: documentos.id, documento: documentos.nombre, versionId: versionesDocumento.id,
    sugerencias: textosDocumento.sugerenciasMga,
  }).from(documentos)
    .innerJoin(versionesDocumento, eq(documentos.versionActualId, versionesDocumento.id))
    .leftJoin(textosDocumento, eq(textosDocumento.versionId, versionesDocumento.id))
    .where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn),
      sql`${referenciaDeHuella(versionesDocumento.sha256)} is null`))
    .orderBy(documentos.nombre);
}
