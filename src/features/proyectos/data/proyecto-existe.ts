import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

export async function proyectoExiste(id: string) {
  const fila = await db.query.proyectos.findFirst({ where: eq(proyectos.id, id), columns: { id: true } });
  return Boolean(fila);
}
