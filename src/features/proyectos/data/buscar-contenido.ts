import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentos, textosDocumento } from "@/db/schema";

/** Coincidencia literal en la versión vigente. Solo salen los identificadores. */
export async function buscarContenido(proyectoId: string, consulta: string) {
  const filas = await db.select({ id: documentos.id }).from(documentos)
    .innerJoin(textosDocumento, eq(documentos.versionActualId, textosDocumento.versionId))
    .where(and(
      eq(documentos.proyectoId, proyectoId),
      isNull(documentos.eliminadoEn),
      sql`strpos(translate(lower(${textosDocumento.texto}), 'áéíóúü', 'aeiouu'), translate(lower(${consulta}::text), 'áéíóúü', 'aeiouu')) > 0`,
    ));
  return filas.map((fila) => fila.id);
}
