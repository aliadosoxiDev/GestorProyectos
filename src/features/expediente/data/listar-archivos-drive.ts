import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, documentos } from "@/db/schema";

/** Lo que ya se copió de la carpeta de Drive del proyecto, para compararlo con la carpeta. */
export async function listarArchivosDrive(proyectoId: string) {
  const filas = await db
    .select({
      archivoId: archivosDrive.archivoId,
      ruta: archivosDrive.ruta,
      versionDrive: archivosDrive.versionDrive,
      md5: archivosDrive.md5,
      estado: archivosDrive.estado,
      documentoId: archivosDrive.documentoId,
      eliminadoEn: documentos.eliminadoEn,
    })
    .from(archivosDrive)
    .leftJoin(documentos, eq(documentos.id, archivosDrive.documentoId))
    .where(eq(archivosDrive.proyectoId, proyectoId));
  return filas.map(({ eliminadoEn, ...f }) => ({ ...f, vigente: f.documentoId !== null && eliminadoEn === null }));
}
