import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, proyectos } from "@/db/schema";

/**
 * La idea del proyecto para leerla por fuera del chat: la última versión ya
 * propuesta, en qué va la ideación más reciente (puede ser otra, si se está
 * rehaciendo) y cuál es la última aprobada, que es la que usan las etapas
 * siguientes. Null si el proyecto no existe.
 */
export async function obtenerIdeaParaLeer(proyectoId: string) {
  const [proyecto, ultima, propuesta, aprobada] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.ideaciones.findFirst({
      where: eq(ideaciones.proyectoId, proyectoId),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { id: true, estado: true, updatedAt: true, perfil: true, validacion: true, preguntas: true },
    }),
    db.query.ideaciones.findFirst({
      where: and(
        eq(ideaciones.proyectoId, proyectoId),
        inArray(ideaciones.estado, ["esperando_revision", "aprobada", "rechazada"]),
        isNotNull(ideaciones.perfil),
      ),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { id: true, estado: true, modelo: true, perfil: true, validacion: true, perfilValidado: true, investigacion: true, respuestas: true, comentarioRevision: true },
    }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { id: true, perfil: true },
    }),
  ]);
  return proyecto ? { proyecto, ultima: ultima ?? null, propuesta: propuesta ?? null, aprobada: aprobada ?? null } : null;
}

export type IdeaParaLeer = NonNullable<Awaited<ReturnType<typeof obtenerIdeaParaLeer>>>;
