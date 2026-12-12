import "server-only";
import { and, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/**
 * Textos de varios archivos subidos desde la app en una sola consulta, por id.
 * Los que no existen o no tienen texto no vienen en el mapa.
 */
export async function obtenerTextosBiblioteca(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const filas = await db
    .select({ id: documentosBiblioteca.id, texto: documentosBiblioteca.texto })
    .from(documentosBiblioteca)
    .where(and(inArray(documentosBiblioteca.id, ids), isNotNull(documentosBiblioteca.texto)));
  return new Map(filas.map((f) => [f.id, f.texto!]));
}
