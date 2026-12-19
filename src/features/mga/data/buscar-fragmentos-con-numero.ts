import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { referenciaDeHuella } from "@/db/expediente";
import { documentos, fragmentosDocumento, versionesDocumento } from "@/db/schema";

/** Cuántos fragmentos se traen como máximo antes de ordenarlos. */
const MAX_FRAGMENTOS = 60;

/**
 * Los fragmentos del expediente vigente del proyecto donde aparece alguna de
 * las formas de un número (`formasDeNumero`), sin las copias de la biblioteca.
 * La coincidencia es por texto: quien llama descarta los que lo traen dentro
 * de otro número.
 */
export async function buscarFragmentosConNumero(proyectoId: string, formas: readonly string[]) {
  if (formas.length === 0) return [];
  return db
    .select({
      versionId: fragmentosDocumento.versionId,
      orden: fragmentosDocumento.orden,
      pagina: fragmentosDocumento.pagina,
      texto: fragmentosDocumento.texto,
      documentoId: documentos.id,
      documento: documentos.nombre,
    })
    .from(fragmentosDocumento)
    .innerJoin(documentos, eq(documentos.versionActualId, fragmentosDocumento.versionId))
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, fragmentosDocumento.versionId))
    .where(
      and(
        eq(documentos.proyectoId, proyectoId),
        isNull(documentos.eliminadoEn),
        sql`${referenciaDeHuella(versionesDocumento.sha256)} is null`,
        or(...formas.map((f) => sql`strpos(${fragmentosDocumento.texto}, ${f}) > 0`)),
      ),
    )
    .orderBy(documentos.nombre, fragmentosDocumento.orden)
    .limit(MAX_FRAGMENTOS);
}
