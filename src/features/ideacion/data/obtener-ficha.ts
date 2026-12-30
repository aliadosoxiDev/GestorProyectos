import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** La ficha del proyecto, sin su expediente ni sus evaluaciones. */
export async function obtenerFicha(proyectoId: string) {
  return db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) });
}
