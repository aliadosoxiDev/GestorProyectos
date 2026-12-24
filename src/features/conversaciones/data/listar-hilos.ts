import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos } from "@/db/schema";

/**
 * Los hilos del proyecto, de todas sus etapas: los principales primero y luego
 * el que se movió más reciente.
 */
export async function listarHilos(proyectoId: string) {
  return db
    .select()
    .from(hilos)
    .where(eq(hilos.proyectoId, proyectoId))
    .orderBy(desc(hilos.principal), desc(hilos.updatedAt));
}
