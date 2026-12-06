import "server-only";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/**
 * Si la extracción de texto sí terminó pero falló la clasificación automática,
 * publica el archivo con su texto extraído y una descripción base para que
 * Hugo igualmente lo pueda consultar. Devuelve true si había texto que salvar.
 */
export async function publicarTextoSinClasificar(id: string, descripcionRespaldo: string): Promise<boolean> {
  const filas = await db
    .update(documentosBiblioteca)
    .set({ estado: "texto", descripcion: descripcionRespaldo })
    .where(and(eq(documentosBiblioteca.id, id), isNull(documentosBiblioteca.estado), isNotNull(documentosBiblioteca.texto)))
    .returning({ id: documentosBiblioteca.id });
  return filas.length > 0;
}
