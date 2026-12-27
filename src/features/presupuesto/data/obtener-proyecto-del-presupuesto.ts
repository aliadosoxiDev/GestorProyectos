import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/**
 * Solo la ficha del proyecto, o null si no existe. Para los pasos que no leen
 * el expediente: `obtenerInsumosPresupuesto` descarga el texto de todos sus documentos.
 */
export async function obtenerProyectoDelPresupuesto(proyectoId: string) {
  return (await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) })) ?? null;
}
