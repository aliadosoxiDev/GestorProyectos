import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";

/**
 * El documento vigente del proyecto cuya versión actual tiene ese
 * SHA-256, o null. Una carpeta con el mismo archivo en dos subcarpetas lo
 * subía dos veces: en el expediente de Risaralda, dos hojas de 11 millones de
 * caracteres duplicaban el 38 % del texto que leían los agentes.
 */
export async function documentoConHuella(proyectoId: string, sha256: string): Promise<{ id: string; nombre: string } | null> {
  const [doc] = await db
    .select({ id: documentos.id, nombre: documentos.nombre })
    .from(documentos)
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
    .where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn), eq(versionesDocumento.sha256, sha256)))
    .limit(1);
  return doc ?? null;
}
