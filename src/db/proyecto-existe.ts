import "server-only";
import { eq } from "drizzle-orm";
import { db } from "./index";
import { proyectos } from "./schema";

/** Lo consultan las acciones del proyecto y las de su expediente antes de escribir. */
export async function proyectoExiste(id: string) {
  const fila = await db.query.proyectos.findFirst({ where: eq(proyectos.id, id), columns: { id: true } });
  return Boolean(fila);
}
