import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";

/**
 * Hugo empezó a armar el presupuesto. Crea la fila si es el primero del
 * proyecto, y el tope de la corrida se cuenta desde aquí. No toca la
 * versión: lo que había sigue a la vista y editable mientras Hugo trabaja, y
 * al guardar se respeta lo que el equipo cambie.
 */
export async function marcarArmando(proyectoId: string) {
  await db
    .insert(presupuestos)
    .values({ proyectoId, estado: "armando", armandoDesde: sql`now()` })
    .onConflictDoUpdate({
      target: presupuestos.proyectoId,
      set: { estado: "armando", error: null, armandoDesde: sql`now()` },
    });
}
