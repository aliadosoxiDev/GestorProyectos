import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { ideaciones, mensajesHilo, proyectos } from "@/db/schema";
import { cadenaDeVersiones, type VersionAnterior } from "../conversacion";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";

/**
 * Lo que Hugo necesita para contestar en un hilo sobre una idea ya propuesta:
 * la ficha del proyecto, el perfil, el dictamen del validador, la
 * investigación, las decisiones del equipo, lo que se habló en el hilo, las
 * versiones de las que viene la idea (con el nombre de cada una, para marcar
 * los mensajes que hablan de ellas) y el expediente con el texto que tenga
 * guardado (para buscar y leer, y sus nombres para comprobar las fuentes).
 * Null si algo no existe.
 */
export async function obtenerContextoConversacionIdea(ideacionId: string, hiloId: string) {
  const ideacion = await db.query.ideaciones.findFirst({
    where: eq(ideaciones.id, ideacionId),
    columns: {
      id: true,
      proyectoId: true,
      estado: true,
      perfil: true,
      validacion: true,
      perfilValidado: true,
      calculos: true,
      investigacion: true,
      respuestas: true,
    },
  });
  if (!ideacion?.perfil) return null;

  const [proyecto, delProyecto, docs, filas] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, ideacion.proyectoId) }),
    db.query.ideaciones.findMany({
      where: eq(ideaciones.proyectoId, ideacion.proyectoId),
      columns: { id: true, basadaEn: true, estado: true, origen: true, indicaciones: true, comentarioRevision: true, perfil: true },
    }),
    expedienteConMetadatos(ideacion.proyectoId),
    db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
  ]);
  if (!proyecto) return null;

  const versiones: VersionAnterior[] = delProyecto.map(({ perfil, ...v }) => ({ ...v, nombre: perfil?.nombre ?? null }));
  return {
    ideacion: { ...ideacion, perfil: ideacion.perfil },
    proyecto,
    anteriores: cadenaDeVersiones(ideacion.id, versiones),
    nombres: new Map(versiones.map((v) => [v.id, v.nombre])),
    documentos: docs.map((d) => d.nombre),
    expediente: docs,
    mensajes: filas.map(filaAMensaje),
  };
}
