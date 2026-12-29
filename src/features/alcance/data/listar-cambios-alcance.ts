import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { cambiosAlcance } from "@/db/schema";

/** Los cambios propuestos y las decisiones del equipo sobre el alcance, lo más reciente primero. */
export function listarCambiosAlcance(proyectoId: string) {
  return db.select().from(cambiosAlcance).where(eq(cambiosAlcance.proyectoId, proyectoId)).orderBy(desc(cambiosAlcance.createdAt), desc(cambiosAlcance.id));
}
