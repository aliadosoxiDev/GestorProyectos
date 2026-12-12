import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentos, ideaciones, mensajesHilo, proyectos, type TrabajoMensaje } from "@/db/schema";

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

  const [proyecto, docs, anterior, trabajos] = await Promise.all([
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
    // Lo que Hugo buscó al conversar sobre la idea anterior, en cualquier hilo.
    ideacion.basadaEn
      ? db
          .select({ trabajo: sql<TrabajoMensaje>`${mensajesHilo.datos} -> 'trabajo'` })
          .from(mensajesHilo)
          .where(and(eq(mensajesHilo.ideacionId, ideacion.basadaEn), isNotNull(sql`${mensajesHilo.datos} -> 'trabajo'`)))
          .orderBy(asc(mensajesHilo.createdAt))
      : [],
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
    /**
     * La investigación de la idea en que se basa: un ajuste no vuelve a buscar
     * en internet. Trae también lo que Hugo encontró al conversar sobre ella.
     */
    investigacionAnterior: anterior?.investigacion
      ? {
          informe: anterior.investigacion,
          paginas: paginasSinRepetir([
            ...anterior.traza.flatMap((e) => (e.tipo === "investigacion" ? e.paginas : [])),
            ...trabajos.flatMap((t) => t.trabajo.paginas),
          ]),
        }
      : null,
  };
}

function paginasSinRepetir(paginas: { url: string; titulo: string | null }[]) {
  return [...new Map(paginas.map((p) => [p.url, p])).values()];
}
