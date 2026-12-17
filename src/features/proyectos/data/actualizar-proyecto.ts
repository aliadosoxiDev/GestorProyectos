import "server-only";
import { and, eq, inArray, notExists } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, proyectos, type NuevoProyecto } from "@/db/schema";
import { ESTADOS_INICIALES } from "../domain/estados";

type Cambios = Pick<
  NuevoProyecto,
  | "nombre"
  | "entidad"
  | "contribuyente"
  | "departamento"
  | "municipios"
  | "descripcion"
  | "modalidad"
  | "opcion"
  | "fase"
  | "lineaInversion"
  | "tipoIntervencion"
  | "tipologia"
  | "bpin"
  | "origen"
  | "formuladoPor"
  | "estado"
>;

/**
 * Solo toca proyectos recién creados por el asistente: en su etapa de inicio
 * y sin ninguna evaluación. Así cambiar la etapa no sirve para saltarse la
 * revisión humana de un proyecto ya evaluado. Devuelve null si no existe o
 * ya no se puede corregir.
 */
export async function actualizarProyecto(id: string, cambios: Cambios) {
  const sinEvaluaciones = notExists(db.select({ id: evaluaciones.id }).from(evaluaciones).where(eq(evaluaciones.proyectoId, id)));
  const [proyecto] = await db
    .update(proyectos)
    .set(cambios)
    .where(
      and(
        eq(proyectos.id, id),
        inArray(proyectos.estado, ESTADOS_INICIALES),
        sinEvaluaciones,
      ),
    )
    .returning({ id: proyectos.id });
  return proyecto ?? null;
}
