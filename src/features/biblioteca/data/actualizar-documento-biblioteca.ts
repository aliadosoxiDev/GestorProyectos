import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";
import type { MetadatosBiblioteca } from "../schemas";

/**
 * Corrige título, descripción, categoría, versión y alcance. Devuelve false si
 * no existe o si Hugo todavía lo está ubicando (sin estado): su clasificación
 * pisaría lo editado.
 */
export async function actualizarDocumentoBiblioteca(slug: string, datos: MetadatosBiblioteca): Promise<boolean> {
  const filas = await db
    .update(documentosBiblioteca)
    .set(datos)
    .where(and(eq(documentosBiblioteca.slug, slug), isNotNull(documentosBiblioteca.estado)))
    .returning({ id: documentosBiblioteca.id });
  return filas.length > 0;
}
