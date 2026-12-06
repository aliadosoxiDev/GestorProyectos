import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";
import type { MetadatosBiblioteca } from "../schemas";

/**
 * Guarda la ubicación y el resumen propuestos por Hugo y deja el archivo
 * publicado (`estado: "texto"`) para que entre al índice del chat.
 */
export async function guardarClasificacionBiblioteca(id: string, datos: MetadatosBiblioteca) {
  const filas = await db
    .update(documentosBiblioteca)
    .set({ ...datos, estado: "texto" })
    .where(eq(documentosBiblioteca.id, id))
    .returning({ id: documentosBiblioteca.id });
  return filas.length > 0;
}
