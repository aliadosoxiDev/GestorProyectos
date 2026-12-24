import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, ideaciones, proyectos } from "@/db/schema";

/**
 * La línea del proyecto y sus criterios aprobados. En ideación el proyecto
 * casi nunca tiene línea, se fija al pasar a estructuración: vale la que
 * propone su última idea. Sin línea o sin criterios, `contenido` es null.
 */
export async function criteriosDeProyecto(proyectoId: string) {
  const [proyecto] = await db.select({ linea: proyectos.lineaInversion }).from(proyectos).where(eq(proyectos.id, proyectoId));
  if (!proyecto) return null;
  const linea = proyecto.linea ?? (await lineaDeLaIdea(proyectoId));
  if (!linea) return { linea: null, contenido: null };
  const [criterios] = await db.select({ contenido: criteriosLinea.contenido }).from(criteriosLinea).where(eq(criteriosLinea.linea, linea));
  return { linea, contenido: criterios?.contenido ?? null };
}

async function lineaDeLaIdea(proyectoId: string) {
  const [idea] = await db
    .select({ perfil: ideaciones.perfil })
    .from(ideaciones)
    .where(and(eq(ideaciones.proyectoId, proyectoId), isNotNull(ideaciones.perfil)))
    .orderBy(desc(ideaciones.createdAt))
    .limit(1);
  return idea?.perfil?.clasificacion?.lineaInversion ?? null;
}
