import "server-only";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";

/**
 * Hugo empezó a armar el presupuesto. Crea la fila si es el primero del
 * proyecto. No toca la versión: lo que había sigue a la vista y editable
 * mientras Hugo trabaja, y al guardar se respeta lo que el equipo cambie.
 */
export async function marcarArmando(proyectoId: string) {
  await db
    .insert(presupuestos)
    .values({ proyectoId, estado: "armando" })
    .onConflictDoUpdate({
      target: presupuestos.proyectoId,
      set: { estado: "armando", error: null },
    });
}
