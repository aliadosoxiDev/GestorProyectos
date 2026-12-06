import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type NuevoProyecto } from "@/db/schema";

type Cambios = Pick<NuevoProyecto, "nombre" | "entidad" | "contribuyente" | "departamento" | "municipios" | "descripcion" | "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia" | "bpin">;

/**
 * Solo toca proyectos en borrador: uno en evaluación o revisión ya no se
 * corrige desde el asistente. Devuelve null si no existe o no está en borrador.
 */
export async function actualizarProyecto(id: string, cambios: Cambios) {
  const [proyecto] = await db
    .update(proyectos)
    .set(cambios)
    .where(and(eq(proyectos.id, id), eq(proyectos.estado, "borrador")))
    .returning({ id: proyectos.id });
  return proyecto ?? null;
}
