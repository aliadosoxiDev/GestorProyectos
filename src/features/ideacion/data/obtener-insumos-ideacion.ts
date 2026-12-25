import "server-only";
import { and, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { ideaciones, mensajesFase, mensajesHilo, proyectos, type TrabajoMensaje } from "@/db/schema";
import { calculosVigentes } from "../domain/calculos";
import { filaAMensaje, mensajeDeOtraEtapa } from "@/features/ideacion/mensajes-hilo";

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

  const [proyecto, docs, anterior, trabajos, trabajosFase, conversacion, conversacionFase] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, ideacion.proyectoId) }),
    expedienteConMetadatos(ideacion.proyectoId),
    ideacion.basadaEn
      ? db.query.ideaciones.findFirst({
          where: eq(ideaciones.id, ideacion.basadaEn),
          columns: { estado: true, perfil: true, comentarioRevision: true, investigacion: true, traza: true, calculos: true },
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
    ideacion.basadaEn
      ? db
          .select({ trabajo: sql<TrabajoMensaje>`${mensajesFase.datos} -> 'trabajo'` })
          .from(mensajesFase)
          .where(and(eq(mensajesFase.ideacionId, ideacion.basadaEn), isNotNull(sql`${mensajesFase.datos} -> 'trabajo'`)))
          .orderBy(asc(mensajesFase.createdAt))
      : [],
    // Sin idea anterior, lo que se habló en el chat antes de lanzar esta corrida.
    !ideacion.basadaEn && ideacion.hiloId
      ? db
          .select()
          .from(mensajesHilo)
          .where(and(eq(mensajesHilo.hiloId, ideacion.hiloId), isNull(mensajesHilo.ideacionId), lt(mensajesHilo.createdAt, ideacion.createdAt)))
          .orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id))
      : [],
    // Los de otra etapa no entran: la conversación de antes de idear es la de Ideación.
    !ideacion.basadaEn && ideacion.hiloId
      ? db
          .select()
          .from(mensajesFase)
          .where(
            and(
              eq(mensajesFase.hiloId, ideacion.hiloId),
              isNull(mensajesFase.ideacionId),
              sql`${mensajesFase.datos} ->> 'etapa' = 'ideacion'`,
              lt(mensajesFase.createdAt, ideacion.createdAt),
            ),
          )
          .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id))
      : [],
  ]);
  if (!proyecto) return null;

  return {
    proyecto,
    documentos: docs,
    indicaciones: ideacion.indicaciones,
    /** Lo que se habló en el chat antes de la primera idea. Vacío en un ajuste. */
    conversacion: [...conversacion.map(filaAMensaje), ...conversacionFase.map((f) => mensajeDeOtraEtapa(f, null))].sort((a, b) => a.en.localeCompare(b.en)),
    /** Hugo pregunta una sola vez por ideación. */
    yaPregunto: ideacion.preguntas !== null,
    respuestas: ideacion.respuestas,
    // El comentario de revisión solo es un pedido de ajuste si la idea se rechazó. En una aprobada es la
    // nota de aprobación, y lo que se pide cambiar llega en las indicaciones.
    anterior: anterior?.perfil
      ? { perfil: anterior.perfil, comentario: anterior.estado === "rechazada" ? anterior.comentarioRevision : null }
      : null,
    /** Cuentas de la idea en que se basa: el ajuste conserva sus cifras. */
    calculosAnteriores: calculosVigentes(anterior?.calculos ?? [], docs),
    /**
     * La investigación de la idea en que se basa: un ajuste no vuelve a buscar
     * en internet. Trae también lo que Hugo encontró al conversar sobre ella.
     */
    investigacionAnterior: anterior?.investigacion
      ? {
          informe: anterior.investigacion,
          paginas: paginasSinRepetir([
            ...anterior.traza.flatMap((e) => (e.tipo === "investigacion" ? e.paginas : [])),
            ...[...trabajos, ...trabajosFase].flatMap((t) => t.trabajo.paginas),
          ]),
        }
      : null,
  };
}

function paginasSinRepetir(paginas: { url: string; titulo: string | null }[]) {
  return [...new Map(paginas.map((p) => [p.url, p])).values()];
}
