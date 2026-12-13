import "server-only";
import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { documentos, evaluaciones, formulaciones, ideaciones, presupuestos, proyectos, resultadosRequisito } from "@/db/schema";

/**
 * Lo que necesita el agente formulador: la ficha del proyecto, el expediente
 * (sin el contenido, que está en Storage), la última idea aprobada, la última
 * evaluación aprobada con los requisitos que no se cumplen del todo, el
 * presupuesto y el cronograma de Estructuración, lo que pidió la persona y,
 * si se piden ajustes, el documento anterior con su revisión. Devuelve null si la formulación o el proyecto no existen.
 */
export async function obtenerInsumosFormulacion(formulacionId: string) {
  const formulacion = await db.query.formulaciones.findFirst({ where: eq(formulaciones.id, formulacionId) });
  if (!formulacion) return null;
  const { proyectoId } = formulacion;

  const [proyecto, docs, idea, evaluacion, presupuesto, anterior] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.documentos.findMany({
      where: eq(documentos.proyectoId, proyectoId),
      orderBy: [asc(documentos.createdAt), asc(documentos.id)],
      with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
    }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.evaluaciones.findFirst({
      where: and(eq(evaluaciones.proyectoId, proyectoId), eq(evaluaciones.estado, "aprobada")),
      orderBy: [desc(evaluaciones.createdAt)],
      columns: { resumen: true, riesgos: true, comentarioRevision: true },
      with: {
        resultados: {
          where: ne(resultadosRequisito.veredicto, "cumple"),
          columns: { codigo: true, nombre: true, veredicto: true, justificacion: true },
          orderBy: [asc(resultadosRequisito.codigo)],
        },
      },
    }),
    db.query.presupuestos.findFirst({
      where: eq(presupuestos.proyectoId, proyectoId),
      columns: { presupuesto: true, cronograma: true },
    }),
    formulacion.basadaEn
      ? db.query.formulaciones.findFirst({
          where: eq(formulaciones.id, formulacion.basadaEn),
          columns: { documento: true, comentarioRevision: true },
        })
      : undefined,
  ]);
  if (!proyecto) return null;

  return {
    proyecto,
    documentos: docs,
    idea: idea?.perfil ?? null,
    evaluacion: evaluacion ?? null,
    // Mientras Hugo arma por primera vez la fila existe sin presupuesto.
    presupuesto: presupuesto?.presupuesto ? { presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma } : null,
    indicaciones: formulacion.indicaciones,
    anterior: anterior?.documento ? { documento: anterior.documento, comentario: anterior.comentarioRevision } : null,
  };
}

export type InsumosFormulacion = NonNullable<Awaited<ReturnType<typeof obtenerInsumosFormulacion>>>;
