import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos } from "@/db/schema";

/** Lo necesario para extraer el texto de un documento. Null si ya no existe. */
export async function obtenerDocumento(id: string) {
  const doc = await db.query.documentos.findFirst({
    where: eq(documentos.id, id),
    columns: { id: true, nombre: true, mimeType: true, storagePath: true },
  });
  return doc ?? null;
}
