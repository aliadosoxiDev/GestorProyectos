import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { referenciaDeHuella } from "@/db/expediente";
import { documentos, fragmentosDocumento, versionesDocumento, textosDocumento } from "@/db/schema";

export async function leerSoporte(versionId: string) {
  const [doc] = await db.select({
    proyectoId: documentos.proyectoId, documentoId: documentos.id, documento: documentos.nombre,
    versionId: versionesDocumento.id, huella: textosDocumento.huella,
  }).from(documentos)
    .innerJoin(versionesDocumento, eq(documentos.versionActualId, versionesDocumento.id))
    .innerJoin(textosDocumento, eq(textosDocumento.versionId, versionesDocumento.id))
    .where(and(eq(versionesDocumento.id, versionId), isNull(documentos.eliminadoEn),
      sql`${referenciaDeHuella(versionesDocumento.sha256)} is null`));
  if (!doc) return null;
  const fragmentos = await db.select({
    orden: fragmentosDocumento.orden, pagina: fragmentosDocumento.pagina, texto: fragmentosDocumento.texto,
  }).from(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId)).orderBy(fragmentosDocumento.orden);
  return { ...doc, fragmentos };
}
