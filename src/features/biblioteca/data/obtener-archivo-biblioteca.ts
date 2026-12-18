import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Lo necesario para extraer el texto de un archivo subido. Null si ya no existe. */
export async function obtenerArchivoBiblioteca(id: string) {
  const fila = await db.query.documentosBiblioteca.findFirst({
    columns: { id: true, slug: true, archivo: true, storagePath: true, mimeType: true },
    where: eq(documentosBiblioteca.id, id),
  });
  return fila ?? null;
}
