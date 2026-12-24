import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/** El perfil de la última idea aprobada del proyecto, o undefined. */
export async function obtenerIdeaAprobada(proyectoId: string) {
  return db.query.ideaciones.findFirst({
    where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
    orderBy: [desc(ideaciones.createdAt)],
    columns: { id: true, perfil: true, revisadaEn: true },
  });
}
