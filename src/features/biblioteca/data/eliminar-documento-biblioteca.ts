import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Retira un archivo subido desde la app. Devuelve la ruta del original para borrarlo de Storage, o null si no existía. */
export async function eliminarDocumentoBiblioteca(slug: string): Promise<string | null> {
  const [fila] = await db
    .delete(documentosBiblioteca)
    .where(eq(documentosBiblioteca.slug, slug))
    .returning({ storagePath: documentosBiblioteca.storagePath });
  return fila?.storagePath ?? null;
}
