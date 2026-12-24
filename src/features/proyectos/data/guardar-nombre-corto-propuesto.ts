import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/**
 * Guarda la propuesta de Hugo solo si nadie escribió un nombre corto mientras
 * tanto y el nombre oficial sigue siendo el que leyó. No toca `updatedAt`, que
 * ordena el tablero por actividad real. Devuelve false si no se guardó.
 */
export async function guardarNombreCortoPropuesto(id: string, nombreLeido: string, nombreCorto: string) {
  const filas = await db
    .update(proyectos)
    .set({ nombreCorto, updatedAt: sql`${proyectos.updatedAt}` })
    .where(and(eq(proyectos.id, id), eq(proyectos.nombre, nombreLeido), isNull(proyectos.nombreCorto)))
    .returning({ id: proyectos.id });
  return filas.length > 0;
}
