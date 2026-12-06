import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";
import type { MetadatosBiblioteca } from "../schemas";

/**
 * Guarda la ubicación y el resumen propuestos por Hugo y deja el archivo
 * publicado (`estado: "texto"`) para que entre al índice del chat. Solo toca
 * los que siguen sin estado: si alguien ya lo editó o se publicó por otro
 * camino, no pisa esos datos. Devuelve false si no actualizó nada.
 */
export async function guardarClasificacionBiblioteca(id: string, datos: MetadatosBiblioteca) {
  const filas = await db
    .update(documentosBiblioteca)
    .set({ ...datos, estado: "texto", ubicacionPendiente: false })
    .where(and(eq(documentosBiblioteca.id, id), isNull(documentosBiblioteca.estado)))
    .returning({ id: documentosBiblioteca.id });
  return filas.length > 0;
}
