import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";
import type { MetadatosBiblioteca } from "../schemas";

/** Corrige título, descripción, categoría, versión y alcance. Devuelve false si no existe. */
export async function actualizarDocumentoBiblioteca(slug: string, datos: MetadatosBiblioteca): Promise<boolean> {
  const filas = await db
    .update(documentosBiblioteca)
    .set(datos)
    .where(eq(documentosBiblioteca.slug, slug))
    .returning({ id: documentosBiblioteca.id });
  return filas.length > 0;
}
