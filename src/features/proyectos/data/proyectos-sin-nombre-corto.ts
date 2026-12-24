import "server-only";
import { desc, isNull } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/** Proyectos a los que Hugo aún debe proponerles nombre corto, primero los más activos. */
export function proyectosSinNombreCorto(limite: number) {
  return db
    .select({ id: proyectos.id, nombre: proyectos.nombre, departamento: proyectos.departamento, municipios: proyectos.municipios })
    .from(proyectos)
    .where(isNull(proyectos.nombreCorto))
    .orderBy(desc(proyectos.updatedAt))
    .limit(limite);
}
