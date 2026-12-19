import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { referenciaDeHuella } from "@/db/expediente";
import { documentos, fragmentosDocumento, versionesDocumento } from "@/db/schema";

/**
 * Un fragmento del expediente por su versión y su orden, solo si es de la
 * versión vigente de un documento del proyecto y no es una copia de la
 * biblioteca. Null si no.
 */
export async function obtenerFragmentoExpediente(proyectoId: string, versionId: string, orden: number) {
  const [fila] = await db
    .select({
      versionId: fragmentosDocumento.versionId,
      pagina: fragmentosDocumento.pagina,
      texto: fragmentosDocumento.texto,
      documentoId: documentos.id,
      documento: documentos.nombre,
    })
    .from(fragmentosDocumento)
    .innerJoin(documentos, eq(documentos.versionActualId, fragmentosDocumento.versionId))
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, fragmentosDocumento.versionId))
    .where(
      and(
        eq(fragmentosDocumento.versionId, versionId),
        eq(fragmentosDocumento.orden, orden),
        eq(documentos.proyectoId, proyectoId),
        isNull(documentos.eliminadoEn),
        sql`${referenciaDeHuella(versionesDocumento.sha256)} is null`,
      ),
    )
    .limit(1);
  return fila ?? null;
}
