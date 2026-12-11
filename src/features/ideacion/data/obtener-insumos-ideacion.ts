import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, ideaciones, proyectos } from "@/db/schema";

/**
 * Lo que necesita el agente de ideación: la ficha del proyecto, los documentos
 * que se hayan subido (sin el contenido, que está en Storage), lo que pidió la
 * persona, sus decisiones ante las preguntas de Hugo y, si se piden ajustes, la idea anterior con su revisión
 * y su investigación.
 * Devuelve null si la ideación o el proyecto no existen.
 */
export async function obtenerInsumosIdeacion(ideacionId: string) {
  const ideacion = await db.query.ideaciones.findFirst({ where: eq(ideaciones.id, ideacionId) });
  if (!ideacion) return null;

  const [proyecto, docs, anterior] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, ideacion.proyectoId) }),
    db.query.documentos.findMany({
      where: eq(documentos.proyectoId, ideacion.proyectoId),
      orderBy: [asc(documentos.createdAt), asc(documentos.id)],
      with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
    }),
    ideacion.basadaEn
      ? db.query.ideaciones.findFirst({
          where: eq(ideaciones.id, ideacion.basadaEn),
          columns: { estado: true, perfil: true, comentarioRevision: true, investigacion: true, traza: true },
        })
      : undefined,
  ]);
  if (!proyecto) return null;

  return {
    proyecto,
    documentos: docs,
    indicaciones: ideacion.indicaciones,
    /** Hugo pregunta una sola vez por ideación. */
    yaPregunto: ideacion.preguntas !== null,
    respuestas: ideacion.respuestas,
    // El comentario de revisión solo es un pedido de ajuste si la idea se rechazó. En una aprobada es la
    // nota de aprobación, y lo que se pide cambiar llega en las indicaciones.
    anterior: anterior?.perfil
      ? { perfil: anterior.perfil, comentario: anterior.estado === "rechazada" ? anterior.comentarioRevision : null }
      : null,
    /** La investigación de la idea en que se basa: un ajuste no vuelve a buscar en internet. */
    investigacionAnterior: anterior?.investigacion
      ? {
          informe: anterior.investigacion,
          paginas: anterior.traza.flatMap((e) => (e.tipo === "investigacion" ? e.paginas : [])),
        }
      : null,
  };
}
