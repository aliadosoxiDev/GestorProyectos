import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { versionesDocumento } from "@/db/schema";

/** Lo necesario para extraer el texto de una versión de un documento. Null si ya no existe. */
export async function obtenerVersion(versionId: string) {
  const version = await db.query.versionesDocumento.findFirst({
    where: eq(versionesDocumento.id, versionId),
    columns: { id: true, mimeType: true, storagePath: true },
    with: { texto: { columns: { version: true, estado: true, paginas: true, caracteres: true, indice: true } }, documento: { columns: { nombre: true } } },
  });
  return version ? { texto: version.texto, versionId: version.id, nombre: version.documento.nombre, mimeType: version.mimeType, storagePath: version.storagePath } : null;
}
