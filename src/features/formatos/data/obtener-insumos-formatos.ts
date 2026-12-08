import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, proyectos } from "@/db/schema";

/** El proyecto y la idea aprobada con que se llenan sus formatos. Null si falta alguno o la idea no está aprobada. */
export async function obtenerInsumosFormatos({ proyectoId, ideacionId }: { proyectoId: string; ideacionId: string }) {
  const [proyecto, ideacion] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.ideaciones.findFirst({
      where: eq(ideaciones.id, ideacionId),
      columns: { id: true, proyectoId: true, estado: true, perfil: true, investigacion: true },
    }),
  ]);
  if (!proyecto || !ideacion?.perfil || ideacion.proyectoId !== proyectoId || ideacion.estado !== "aprobada") return null;
  return { proyecto, perfil: ideacion.perfil, investigacion: ideacion.investigacion };
}
