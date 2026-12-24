import "server-only";
import { isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Qué versión del texto tiene cada archivo, sin el texto. Cambia al subir otro archivo o volver a extraerlo. */
export async function listarVersionesTexto() {
  const { id, slug, sha256, versionExtraccion, tokens, texto } = documentosBiblioteca;
  const filas = await db.select({ id, slug, sha256, versionExtraccion, tokens }).from(documentosBiblioteca).where(isNotNull(texto));
  return filas.map((f) => ({ id: f.id, slug: f.slug, version: `${f.sha256} ${f.versionExtraccion} ${f.tokens}` }));
}
