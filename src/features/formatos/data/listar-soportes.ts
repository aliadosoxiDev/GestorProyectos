import "server-only";
import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";

/**
 * Los archivos vigentes del expediente que trajo el equipo, a mano o desde
 * Drive. Los que escribió Hugo no cuentan: su versión actual no tiene autor.
 */
export async function listarSoportes(proyectoId: string) {
  return db
    .select({ id: documentos.id, nombre: documentos.nombre })
    .from(documentos)
    .innerJoin(versionesDocumento, eq(versionesDocumento.id, documentos.versionActualId))
    .where(
      and(
        eq(documentos.proyectoId, proyectoId),
        isNull(documentos.eliminadoEn),
        or(eq(documentos.origen, "drive"), isNotNull(versionesDocumento.creadaPor)),
      ),
    )
    .orderBy(asc(documentos.nombre));
}
