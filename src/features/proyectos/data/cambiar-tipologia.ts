import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { TIPOLOGIAS, type Tipologia } from "@/features/catalogos/tipologias";

/**
 * Elige o corrige la tipología en cualquier estado del proyecto: los creados
 * antes de pedirla también la necesitan. Solo cambia si la tipología es de
 * la línea del proyecto. Devuelve false si no existe o la línea no coincide.
 */
export async function cambiarTipologia(id: string, tipologia: Tipologia) {
  const filas = await db
    .update(proyectos)
    .set({ tipologia })
    .where(and(eq(proyectos.id, id), eq(proyectos.lineaInversion, TIPOLOGIAS[tipologia].linea)))
    .returning({ id: proyectos.id });
  return filas.length > 0;
}
