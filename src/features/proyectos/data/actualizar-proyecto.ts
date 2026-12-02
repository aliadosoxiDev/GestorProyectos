import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type NuevoProyecto } from "@/db/schema";

type Cambios = Pick<NuevoProyecto, "nombre" | "entidad" | "departamento" | "municipio" | "descripcion">;

/** Devuelve null si el proyecto no existe. */
export async function actualizarProyecto(id: string, cambios: Cambios) {
  const [proyecto] = await db
    .update(proyectos)
    .set(cambios)
    .where(eq(proyectos.id, id))
    .returning({ id: proyectos.id });
  return proyecto ?? null;
}
