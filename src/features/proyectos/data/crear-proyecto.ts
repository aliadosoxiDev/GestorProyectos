import "server-only";
import { db } from "@/db";
import { proyectos, type NuevoProyecto } from "@/db/schema";

export async function crearProyecto(valores: NuevoProyecto) {
  const [proyecto] = await db.insert(proyectos).values(valores).returning({ id: proyectos.id });
  return proyecto;
}
