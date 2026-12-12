import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, type FaseHilo } from "@/db/schema";

/** Los hilos de una fase del proyecto: el principal primero y luego el que se movió más reciente. */
export async function listarHilos(proyectoId: string, fase: FaseHilo) {
  return db
    .select()
    .from(hilos)
    .where(and(eq(hilos.proyectoId, proyectoId), eq(hilos.fase, fase)))
    .orderBy(desc(hilos.principal), desc(hilos.updatedAt));
}
