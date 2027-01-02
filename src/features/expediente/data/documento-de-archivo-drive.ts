import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, documentos, versionesDocumento } from "@/db/schema";

/** El documento vigente que la carpeta de Drive del proyecto mantiene a partir de ese archivo, o null. */
export async function documentoDeArchivoDrive(proyectoId: string, archivoId: string) {
  const [doc] = await db
    .select({ id: documentos.id, nombre: documentos.nombre, sha256: versionesDocumento.sha256 })
    .from(archivosDrive)
    .innerJoin(documentos, and(eq(documentos.id, archivosDrive.documentoId), isNull(documentos.eliminadoEn)))
    .leftJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
    .where(and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.archivoId, archivoId)));
  return doc ?? null;
}
