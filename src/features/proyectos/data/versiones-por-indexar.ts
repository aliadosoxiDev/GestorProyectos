import "server-only";
import { and, asc, eq, isNotNull, isNull, or, ne } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento } from "@/db/schema";

/**
 * Las versiones vigentes del expediente con texto de la versión actual del
 * extractor y sin fragmentos de la versión actual del índice. Sin
 * `proyectoId`, las de todos los proyectos. Solo identificadores.
 */
export async function versionesPorIndexar({ extraccion, indice, proyectoId }: { extraccion: number; indice: number; proyectoId?: string }) {
  const filas = await db
    .select({ versionId: textosDocumento.versionId })
    .from(documentos)
    .innerJoin(textosDocumento, eq(textosDocumento.versionId, documentos.versionActualId))
    .where(and(
      isNull(documentos.eliminadoEn),
      proyectoId ? eq(documentos.proyectoId, proyectoId) : undefined,
      eq(textosDocumento.version, extraccion),
      isNotNull(textosDocumento.texto),
      or(isNull(textosDocumento.indice), ne(textosDocumento.indice, indice)),
    ))
    .orderBy(asc(documentos.createdAt));
  return filas.map((f) => f.versionId);
}
