import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos } from "@/db/schema";

/** Metadatos y ruta en Storage de un documento perteneciente al proyecto indicado. */
export async function obtenerDocumentoProyecto(proyectoId: string, documentoId: string) {
  const doc = await db.query.documentos.findFirst({
    where: and(eq(documentos.id, documentoId), eq(documentos.proyectoId, proyectoId)),
    columns: { id: true, proyectoId: true, nombre: true, mimeType: true, storagePath: true, tamanoBytes: true },
  });
  return doc ?? null;
}
