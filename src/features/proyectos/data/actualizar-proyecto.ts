import "server-only";
import { and, eq, exists, inArray, notExists } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, ideaciones, proyectos, type NuevoProyecto } from "@/db/schema";
import { ESTADOS_ASISTENTE } from "../domain/estados";

type Cambios = Pick<
  NuevoProyecto,
  | "nombre"
  | "entidad"
  | "contribuyente"
  | "departamento"
  | "municipios"
  | "otrosTerritorios"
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
 * Solo toca proyectos que lleva el asistente: en ideación o recién pasados a
 * estructuración, y sin ninguna evaluación. Así cambiar la etapa no sirve para
 * saltarse la revisión humana de un proyecto ya evaluado. Pasar a
 * estructuración exige una idea aprobada: ninguna etapa se salta. Devuelve
 * null si no existe o ya no se puede corregir.
 */
export async function actualizarProyecto(id: string, cambios: Cambios) {
  const sinEvaluaciones = notExists(db.select({ id: evaluaciones.id }).from(evaluaciones).where(eq(evaluaciones.proyectoId, id)));
  const ideaAprobada = exists(
    db.select({ id: ideaciones.id }).from(ideaciones).where(and(eq(ideaciones.proyectoId, id), eq(ideaciones.estado, "aprobada"))),
  );
  const [proyecto] = await db
    .update(proyectos)
    .set(cambios)
    .where(
      and(
        eq(proyectos.id, id),
        inArray(proyectos.estado, ESTADOS_ASISTENTE),
        sinEvaluaciones,
        cambios.estado === "expediente" ? ideaAprobada : undefined,
      ),
    )
    .returning({ id: proyectos.id });
  return proyecto ?? null;
}
