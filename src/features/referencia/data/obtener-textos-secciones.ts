import "server-only";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { seccionesBiblioteca } from "@/db/schema";

/**
 * Textos de varias secciones en una sola consulta. La llave del mapa es
 * `<documentoId>/<seccion>`. Las que no existen no vienen en el mapa.
 */
export async function obtenerTextosSecciones(pares: { documentoId: string; seccion: string }[]): Promise<Map<string, string>> {
  if (pares.length === 0) return new Map();
  const filas = await db
    .select({ documentoId: seccionesBiblioteca.documentoId, seccion: seccionesBiblioteca.seccion, texto: seccionesBiblioteca.texto })
    .from(seccionesBiblioteca)
    .where(or(...pares.map((p) => and(eq(seccionesBiblioteca.documentoId, p.documentoId), eq(seccionesBiblioteca.seccion, p.seccion)))));
  return new Map(filas.map((f) => [`${f.documentoId}/${f.seccion}`, f.texto]));
}
