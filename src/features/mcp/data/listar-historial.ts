import "server-only";
import { and, desc, eq, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentos, evaluaciones, formulaciones, ideaciones, versionesDocumento, versionesModeloMga } from "@/db/schema";

/** Todas las versiones guardadas del proyecto, la más reciente primero. De los archivos, los reemplazados y los que se quitaron del expediente. */
export async function listarHistorial(proyectoId: string) {
  const [ideas, evaluacionesHechas, documentosTecnicos, modelos, archivos] = await Promise.all([
    db
      .select({ id: ideaciones.id, fecha: ideaciones.createdAt, estado: ideaciones.estado, nombre: sql<string | null>`${ideaciones.perfil} ->> 'nombre'`, indicaciones: ideaciones.indicaciones })
      .from(ideaciones)
      .where(eq(ideaciones.proyectoId, proyectoId))
      .orderBy(desc(ideaciones.createdAt)),
    db
      .select({ id: evaluaciones.id, fecha: evaluaciones.createdAt, estado: evaluaciones.estado })
      .from(evaluaciones)
      .where(eq(evaluaciones.proyectoId, proyectoId))
      .orderBy(desc(evaluaciones.createdAt)),
    db
      .select({ id: formulaciones.id, fecha: formulaciones.createdAt, estado: formulaciones.estado, indicaciones: formulaciones.indicaciones })
      .from(formulaciones)
      .where(eq(formulaciones.proyectoId, proyectoId))
      .orderBy(desc(formulaciones.createdAt)),
    db
      .select({ id: versionesModeloMga.id, fecha: versionesModeloMga.creadaEn, motivo: versionesModeloMga.motivo, nota: versionesModeloMga.nota })
      .from(versionesModeloMga)
      .where(eq(versionesModeloMga.proyectoId, proyectoId))
      .orderBy(desc(versionesModeloMga.creadaEn)),
    db
      .select({ id: versionesDocumento.id, fecha: versionesDocumento.createdAt, nombre: documentos.nombre, numero: versionesDocumento.numero, eliminadoEn: documentos.eliminadoEn })
      .from(versionesDocumento)
      .innerJoin(documentos, eq(documentos.id, versionesDocumento.documentoId))
      .where(and(eq(documentos.proyectoId, proyectoId), or(isNotNull(documentos.eliminadoEn), ne(versionesDocumento.id, documentos.versionActualId))))
      .orderBy(desc(versionesDocumento.createdAt)),
  ]);
  return { ideas, evaluaciones: evaluacionesHechas, documentosTecnicos, modelosMga: modelos, archivos };
}
