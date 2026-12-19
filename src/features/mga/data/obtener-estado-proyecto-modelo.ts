import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** El estado del proyecto, para saber si su modelo se puede editar. Null si no existe. */
export async function obtenerEstadoProyectoModelo(proyectoId: string) {
  const fila = await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId), columns: { estado: true } });
  return fila?.estado ?? null;
}
