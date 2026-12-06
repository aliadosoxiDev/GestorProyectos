import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** Etapa, clasificación normativa y entidad: lo que decide si el proyecto se puede evaluar. Null si no existe. */
export async function obtenerClasificacion(id: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, id),
    columns: { estado: true, modalidad: true, opcion: true, fase: true, entidad: true },
  });
  return proyecto ?? null;
}
