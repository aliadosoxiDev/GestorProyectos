import "server-only";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { cambiosAlcance } from "@/db/schema";

/** Cuántos cambios de alcance esperan que alguien los confirme. */
export async function contarCambiosPendientes(proyectoId: string): Promise<number> {
  const [fila] = await db
    .select({ total: count() })
    .from(cambiosAlcance)
    .where(and(eq(cambiosAlcance.proyectoId, proyectoId), eq(cambiosAlcance.estado, "pendiente")));
  return fila.total;
}
