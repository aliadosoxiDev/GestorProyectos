import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** Solo el estado del proyecto, para llevarlo a la página de su etapa. Undefined si no existe. */
export async function obtenerEstadoProyecto(id: string) {
  const fila = await db.query.proyectos.findFirst({ where: eq(proyectos.id, id), columns: { estado: true } });
  return fila?.estado;
}
