import "server-only";
import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConTexto, expedienteVigente } from "@/db/expediente";
import { evaluaciones, formulaciones, ideaciones, modelosMga, presupuestos, proyectos, resultadosRequisito, type DatosDocumento } from "@/db/schema";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { obtenerParametrosDelModelo } from "./obtener-parametros-del-modelo";

/**
 * Lo que necesita el agente formulador: la ficha del proyecto, el expediente
 * (sin el contenido, que está en Storage), la última idea aprobada, la última
 * evaluación aprobada con los requisitos que no se cumplen del todo, el
 * presupuesto y el cronograma de Estructuración, el modelo MGA, el alcance confirmado, lo que pidió la persona y,
 * si se piden ajustes, el documento anterior con su revisión. Devuelve null si la formulación o el proyecto no existen.
 */
export const obtenerInsumosFormulacion = (formulacionId: string) => leerInsumos(formulacionId, expedienteConTexto);

/**
 * Los mismos insumos sin el texto de los documentos, que en un expediente
 * grande pesa decenas de MB: para comparar versiones, no para redactar.
 */
export const obtenerInsumosSinTexto = (formulacionId: string) => leerInsumos(formulacionId, expedienteVigente);

async function leerInsumos<D>(formulacionId: string, leerExpediente: (proyectoId: string) => Promise<D[]>) {
  const formulacion = await db.query.formulaciones.findFirst({ where: eq(formulaciones.id, formulacionId) });
  if (!formulacion) return null;
  const { proyectoId } = formulacion;

  const [proyecto, docs, idea, evaluacion, presupuesto, modelo, alcance, anterior] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    leerExpediente(proyectoId),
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
    db.query.modelosMga.findFirst({ where: eq(modelosMga.proyectoId, proyectoId), columns: { modelo: true } }),
    obtenerAlcanceConfirmado(proyectoId),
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
    /** Qué cubre el proyecto según el equipo. Null si nadie lo ha confirmado. */
    alcance,
    // Mientras Hugo arma por primera vez la fila existe sin presupuesto.
    presupuesto: presupuesto?.presupuesto ? { presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma } : null,
    /** Con lo que se resuelven las vistas, las cifras marcadas y los árboles del documento. */
    datos: {
      modelo: modelo?.modelo ?? null,
      presupuesto: presupuesto?.presupuesto ?? null,
      cronograma: presupuesto?.presupuesto ? presupuesto.cronograma : null,
      parametros: await obtenerParametrosDelModelo(modelo?.modelo ?? null),
    } satisfies DatosDocumento,
    indicaciones: formulacion.indicaciones,
    anterior: anterior?.documento ? { documento: anterior.documento, comentario: anterior.comentarioRevision } : null,
  };
}

export type InsumosFormulacion = NonNullable<Awaited<ReturnType<typeof obtenerInsumosFormulacion>>>;
