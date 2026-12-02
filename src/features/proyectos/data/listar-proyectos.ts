import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

export async function listarProyectos() {
  return db.query.proyectos.findMany({
    orderBy: [desc(proyectos.updatedAt)],
    columns: { id: true, nombre: true, entidad: true, municipio: true, estado: true, updatedAt: true },
  });
}
