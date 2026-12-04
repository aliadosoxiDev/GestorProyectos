import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";

/**
 * Un requisito inactivo deja de evaluarse y de mostrarse en el expediente. No
 * se borra: las evaluaciones anteriores apuntan a él.
 */
export async function cambiarActivoRequisito(id: string, activo: boolean) {
  const [fila] = await db.update(requisitos).set({ activo }).where(eq(requisitos.id, id)).returning({ id: requisitos.id });
  return fila ?? null;
}
