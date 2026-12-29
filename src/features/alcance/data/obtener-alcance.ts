import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { alcances, evaluaciones, proyectos } from "@/db/schema";
import { ESTADOS_ASISTENTE } from "@/features/proyectos/domain/estados";

/** El alcance que confirmó el equipo, con lo que hace falta de la ficha para cambiarlo. Null si el proyecto no existe. */
export async function obtenerAlcance(proyectoId: string) {
  const [fila] = await db
    .select({
      estado: proyectos.estado,
      departamento: proyectos.departamento,
      municipios: proyectos.municipios,
      otrosTerritorios: proyectos.otrosTerritorios,
      evaluado: sql<boolean>`exists (select 1 from ${evaluaciones} where ${evaluaciones.proyectoId} = ${proyectoId})`,
      activos: alcances.activos,
      revision: alcances.revision,
    })
    .from(proyectos)
    .leftJoin(alcances, eq(alcances.proyectoId, proyectos.id))
    .where(eq(proyectos.id, proyectoId));
  if (!fila) return null;
  const { evaluado, activos, revision, ...proyecto } = fila;
  return {
    proyecto,
    /** Los municipios de la ficha solo se corrigen antes de evaluar, como en el formulario. */
    fichaEditable: !evaluado && (ESTADOS_ASISTENTE as readonly string[]).includes(proyecto.estado),
    activos: activos ?? [],
    revision: revision ?? 0,
  };
}

export type AlcanceProyecto = NonNullable<Awaited<ReturnType<typeof obtenerAlcance>>>;
