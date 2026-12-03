import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type ColorProyecto } from "@/db/schema";

/**
 * Cambia solo el color: no toca `updatedAt`, que ordena el tablero por
 * actividad real y no por un retoque visual. Devuelve false si no existe.
 */
export async function cambiarColorProyecto(id: string, color: ColorProyecto) {
  const filas = await db
    .update(proyectos)
    .set({ color, updatedAt: sql`${proyectos.updatedAt}` })
    .where(eq(proyectos.id, id))
    .returning({ id: proyectos.id });
  return filas.length > 0;
}
