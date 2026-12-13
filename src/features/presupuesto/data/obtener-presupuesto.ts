import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";

/** El presupuesto y el cronograma del proyecto. Null si nadie los ha armado. */
export async function obtenerPresupuesto(proyectoId: string) {
  const fila = await db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) });
  return fila ?? null;
}
