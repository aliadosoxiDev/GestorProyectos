import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

export type ProyectoReciente = Awaited<ReturnType<typeof listarProyectosRecientes>>[number];

/** Lo justo para elegir un proyecto en un menú, del último que se movió al más quieto. */
export async function listarProyectosRecientes(limite: number) {
  return db
    .select({ id: proyectos.id, nombre: proyectos.nombre, nombreCorto: proyectos.nombreCorto, color: proyectos.color })
    .from(proyectos)
    .orderBy(desc(proyectos.updatedAt))
    .limit(limite);
}
