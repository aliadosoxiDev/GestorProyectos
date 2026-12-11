import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, ideaciones, proyectos } from "@/db/schema";
import { cadenaDeVersiones, type VersionAnterior } from "../conversacion";

/**
 * Lo que Hugo necesita para contestar sobre una idea ya propuesta: la ficha
 * del proyecto, el perfil, el dictamen del validador, la investigación, las
 * decisiones del equipo, lo que ya se habló, las versiones de las que viene
 * la idea (para recordar lo hablado antes de rehacerla) y los nombres de los
 * documentos del expediente (para comprobar las fuentes). Null si algo no existe.
 */
export async function obtenerContextoConversacionIdea(ideacionId: string) {
  const ideacion = await db.query.ideaciones.findFirst({
    where: eq(ideaciones.id, ideacionId),
    columns: {
      id: true,
      proyectoId: true,
      estado: true,
      perfil: true,
      validacion: true,
      investigacion: true,
      respuestas: true,
      conversacion: true,
    },
  });
  if (!ideacion?.perfil) return null;

  const [proyecto, delProyecto, docs] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, ideacion.proyectoId) }),
    db.query.ideaciones.findMany({
      where: eq(ideaciones.proyectoId, ideacion.proyectoId),
      columns: { id: true, basadaEn: true, estado: true, origen: true, indicaciones: true, comentarioRevision: true, perfil: true, conversacion: true },
    }),
    db.query.documentos.findMany({ where: eq(documentos.proyectoId, ideacion.proyectoId), columns: { nombre: true } }),
  ]);
  if (!proyecto) return null;

  const versiones: VersionAnterior[] = delProyecto.map(({ perfil, ...v }) => ({ ...v, nombre: perfil?.nombre ?? null }));
  return {
    ideacion: { ...ideacion, perfil: ideacion.perfil },
    proyecto,
    anteriores: cadenaDeVersiones(ideacion.id, versiones),
    documentos: docs.map((d) => d.nombre),
  };
}
