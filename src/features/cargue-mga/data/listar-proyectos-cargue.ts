import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** Todos los proyectos con lo justo para encontrar uno en la extensión, del último que se movió al más quieto. */
export async function listarProyectosCargue() {
  return db
    .select({
      id: proyectos.id,
      nombre: proyectos.nombre,
      nombreCorto: proyectos.nombreCorto,
      bpin: proyectos.bpin,
      idMga: proyectos.idMga,
      departamento: proyectos.departamento,
      municipios: proyectos.municipios,
    })
    .from(proyectos)
    .orderBy(desc(proyectos.updatedAt));
}
