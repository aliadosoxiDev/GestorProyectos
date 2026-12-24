import "server-only";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { referenciaDeHuella } from "@/db/expediente";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";

const pendientes = and(
  isNull(documentos.eliminadoEn),
  isNull(textosDocumento.ficha),
  eq(textosDocumento.estado, "texto"),
  isNotNull(textosDocumento.texto),
);

/** Solo metadatos para encolar versiones pendientes sin transportar el texto. */
export function pendientesClasificacion(proyectoId: string) {
  return db.select({ versionId: textosDocumento.versionId, referencia: referenciaDeHuella(versionesDocumento.sha256) })
    .from(documentos)
    .innerJoin(versionesDocumento, eq(documentos.versionActualId, versionesDocumento.id))
    .innerJoin(textosDocumento, eq(versionesDocumento.id, textosDocumento.versionId))
    .where(and(pendientes, eq(documentos.proyectoId, proyectoId)));
}
