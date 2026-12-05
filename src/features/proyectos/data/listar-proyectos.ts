import "server-only";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { documentos, ESTADOS_EVALUACION_VIGENTE, evaluaciones, proyectos, resultadosRequisito, type Veredicto } from "@/db/schema";

/*
 * Se usa el select normal y no `db.query`: en los `extras` de la API relacional
 * Drizzle escribe `proyectos.id` sin calificar, y dentro de una subconsulta ese
 * `"id"` se resuelve contra la tabla interna.
 */

/** Última evaluación con dictamen vigente. Una rechazada por la persona no cuenta: su dictamen se descartó. */
const ultima = alias(evaluaciones, "ultima");
const ultimaEvaluacion = db
  .select({ id: ultima.id })
  .from(ultima)
  .where(and(eq(ultima.proyectoId, proyectos.id), inArray(ultima.estado, [...ESTADOS_EVALUACION_VIGENTE])))
  .orderBy(desc(ultima.createdAt))
  .limit(1);

const contarResultados = (veredictos: Veredicto[]) =>
  sql<number>`(${db
    .select({ n: count() })
    .from(resultadosRequisito)
    .where(and(eq(resultadosRequisito.evaluacionId, sql`(${ultimaEvaluacion})`), inArray(resultadosRequisito.veredicto, veredictos)))})`.mapWith(
    Number,
  );

/** Nombres de los documentos más recientes: la vista de carpetas muestra hasta cinco. */
const documentosRecientes = db
  .select({ nombre: documentos.nombre })
  .from(documentos)
  .where(eq(documentos.proyectoId, proyectos.id))
  .orderBy(desc(documentos.createdAt))
  .limit(5);

export async function listarProyectos() {
  return db
    .select({
      id: proyectos.id,
      nombre: proyectos.nombre,
      bpin: proyectos.bpin,
      entidad: proyectos.entidad,
      departamento: proyectos.departamento,
      municipios: proyectos.municipios,
      radicadoEn: proyectos.radicadoEn,
      modalidad: proyectos.modalidad,
      opcion: proyectos.opcion,
      fase: proyectos.fase,
      color: proyectos.color,
      estado: proyectos.estado,
      updatedAt: proyectos.updatedAt,
      documentos: sql<number>`(${db.select({ n: count() }).from(documentos).where(eq(documentos.proyectoId, proyectos.id))})`.mapWith(Number),
      documentosRecientes: sql<string[]>`coalesce((select json_agg(d.nombre) from (${documentosRecientes}) d), '[]'::json)`,
      // Misma base que el panel de evaluación: solo los requisitos que aplican.
      requisitosCumplen: contarResultados(["cumple"]),
      requisitosEvaluables: contarResultados(["cumple", "parcial", "no_cumple"]),
    })
    .from(proyectos)
    .orderBy(desc(proyectos.updatedAt));
}
