import "server-only";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { documentos, proyectos } from "@/db/schema";

export async function listarProyectos() {
  return db.query.proyectos.findMany({
    orderBy: [desc(proyectos.updatedAt)],
    columns: { id: true, nombre: true, entidad: true, municipio: true, estado: true, updatedAt: true },
    extras: {
      documentos: sql<number>`(select count(*)::int from ${documentos} where ${documentos.proyectoId} = ${proyectos.id})`.as(
        "documentos",
      ),
    },
  });
}
