import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

export async function obtenerParaClasificar(versionId: string) {
  const [doc] = await db
    .select({ nombre: documentos.nombre, texto: textosDocumento.texto, sha256: versionesDocumento.sha256 })
    .from(documentos)
    .innerJoin(versionesDocumento, eq(documentos.versionActualId, versionesDocumento.id))
    .innerJoin(textosDocumento, eq(versionesDocumento.id, textosDocumento.versionId))
    .where(and(
      eq(textosDocumento.versionId, versionId),
      eq(textosDocumento.estado, "texto"),
      isNull(documentos.eliminadoEn),
      isNull(textosDocumento.ficha),
    ));
  return doc;
}
