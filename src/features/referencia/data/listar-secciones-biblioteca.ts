import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { seccionesBiblioteca } from "@/db/schema";

/** Las secciones de todos los documentos que se leen por partes, en orden y sin su texto. */
export async function listarSeccionesBiblioteca() {
  return db
    .select({
      documentoId: seccionesBiblioteca.documentoId,
      seccion: seccionesBiblioteca.seccion,
      titulo: seccionesBiblioteca.titulo,
      paginaDesde: seccionesBiblioteca.paginaDesde,
      paginaHasta: seccionesBiblioteca.paginaHasta,
      tokens: seccionesBiblioteca.tokens,
    })
    .from(seccionesBiblioteca)
    .orderBy(asc(seccionesBiblioteca.documentoId), asc(seccionesBiblioteca.orden));
}

export type FilaSeccion = Awaited<ReturnType<typeof listarSeccionesBiblioteca>>[number];
