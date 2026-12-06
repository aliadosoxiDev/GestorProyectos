import "server-only";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

type NuevoDocumento = typeof documentosBiblioteca.$inferInsert;

/**
 * Registra un archivo recién subido. El texto llega después, con
 * `guardarTextoBiblioteca`. Devuelve null si otro registro tomó el slug entre
 * que se eligió y se insertó: quien llama elige otro y reintenta.
 */
export async function crearDocumentoBiblioteca(datos: NuevoDocumento) {
  const [fila] = await db
    .insert(documentosBiblioteca)
    .values(datos)
    .onConflictDoNothing({ target: documentosBiblioteca.slug })
    .returning({ id: documentosBiblioteca.id, slug: documentosBiblioteca.slug });
  return fila ?? null;
}
