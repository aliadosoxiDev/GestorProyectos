import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, formulaciones, ideaciones, textosDocumento, versionesDocumento, versionesModeloMga } from "@/db/schema";

/** Una versión guardada, solo si es de ese proyecto. */
export async function obtenerVersionIdea(proyectoId: string, id: string) {
  const fila = await db.query.ideaciones.findFirst({
    where: and(eq(ideaciones.id, id), eq(ideaciones.proyectoId, proyectoId)),
    columns: {
      createdAt: true, estado: true, indicaciones: true, preguntas: true, respuestas: true, perfil: true, validacion: true,
      investigacion: true, traza: true, documentosOmitidos: true, comentarioRevision: true, error: true,
    },
  });
  return fila ?? null;
}

export async function obtenerVersionFormulacion(proyectoId: string, id: string) {
  const fila = await db.query.formulaciones.findFirst({ where: and(eq(formulaciones.id, id), eq(formulaciones.proyectoId, proyectoId)) });
  return fila ?? null;
}

export async function obtenerVersionModelo(proyectoId: string, id: string) {
  const fila = await db.query.versionesModeloMga.findFirst({
    where: and(eq(versionesModeloMga.id, id), eq(versionesModeloMga.proyectoId, proyectoId)),
    columns: { creadaEn: true, motivo: true, nota: true, modelo: true },
  });
  return fila ?? null;
}

/** El texto de una versión de un archivo, aunque se haya reemplazado o quitado del expediente. */
export async function obtenerVersionArchivo(proyectoId: string, id: string) {
  const [fila] = await db
    .select({ nombre: documentos.nombre, numero: versionesDocumento.numero, fecha: versionesDocumento.createdAt, eliminadoEn: documentos.eliminadoEn, texto: textosDocumento.texto })
    .from(versionesDocumento)
    .innerJoin(documentos, eq(documentos.id, versionesDocumento.documentoId))
    .leftJoin(textosDocumento, eq(textosDocumento.versionId, versionesDocumento.id))
    .where(and(eq(versionesDocumento.id, id), eq(documentos.proyectoId, proyectoId)));
  return fila ?? null;
}
