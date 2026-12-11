import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, proyectos } from "@/db/schema";

/**
 * Lo que Hugo necesita para contestar sobre una idea ya propuesta: la ficha
 * del proyecto, el perfil, el dictamen del validador, la investigación, las
 * decisiones del equipo y lo que ya se habló. Null si algo no existe.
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
  const proyecto = await db.query.proyectos.findFirst({ where: eq(proyectos.id, ideacion.proyectoId) });
  if (!proyecto) return null;
  return { ideacion: { ...ideacion, perfil: ideacion.perfil }, proyecto };
}
