import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { hilos, type FaseHilo } from "@/db/schema";

/**
 * Los hilos de una o varias fases del proyecto: los principales primero y
 * luego el que se movió más reciente.
 */
export async function listarHilos(proyectoId: string, fases: FaseHilo | readonly FaseHilo[]) {
  const lista = typeof fases === "string" ? [fases] : [...fases];
  return db
    .select()
    .from(hilos)
    .where(and(eq(hilos.proyectoId, proyectoId), inArray(hilos.fase, lista)))
    .orderBy(desc(hilos.principal), desc(hilos.updatedAt));
}
