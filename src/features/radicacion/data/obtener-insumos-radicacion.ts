import "server-only";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, formulaciones, ideaciones, presupuestos, proyectos, resultadosRequisito } from "@/db/schema";
import type { InsumosRadicacion } from "../domain/controles";

/**
 * Lo que revisan los controles de radicación: la última formulación, la
 * última evaluación con sus obligatorios que no cumplen, el presupuesto y el
 * costo estimado de la idea aprobada. Null si el proyecto no existe.
 */
export async function obtenerInsumosRadicacion(proyectoId: string): Promise<(InsumosRadicacion & { estado: typeof proyectos.$inferSelect.estado }) | null> {
  const [proyecto, formulacion, evaluacion, presupuesto, idea] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId), columns: { estado: true, opcion: true, fase: true } }),
    db.query.formulaciones.findFirst({
      where: eq(formulaciones.proyectoId, proyectoId),
      orderBy: [desc(formulaciones.createdAt)],
      columns: { estado: true, edicionesDocumento: true, pdfDeEdicion: true, validacion: true },
    }),
    db.query.evaluaciones.findFirst({
      where: eq(evaluaciones.proyectoId, proyectoId),
      orderBy: [desc(evaluaciones.createdAt)],
      columns: { id: true, estado: true },
    }),
    db.query.presupuestos.findFirst({
      where: eq(presupuestos.proyectoId, proyectoId),
      columns: { estado: true, presupuesto: true, cronograma: true },
    }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
  ]);
  if (!proyecto) return null;

  const incumplidos = evaluacion
    ? await db
        .select({ codigo: resultadosRequisito.codigo, nombre: resultadosRequisito.nombre })
        .from(resultadosRequisito)
        .where(
          and(
            eq(resultadosRequisito.evaluacionId, evaluacion.id),
            eq(resultadosRequisito.obligatorio, true),
            eq(resultadosRequisito.veredicto, "no_cumple"),
          ),
        )
        .orderBy(resultadosRequisito.codigo)
    : [];

  return {
    estado: proyecto.estado,
    proyecto: { opcion: proyecto.opcion, fase: proyecto.fase },
    formulacion: formulacion ?? null,
    evaluacion: evaluacion ? { estado: evaluacion.estado, obligatoriosIncumplidos: incumplidos.map((r) => `${r.codigo} ${r.nombre}`) } : null,
    presupuesto: presupuesto ?? null,
    costoEstimado: idea?.perfil?.costoEstimado?.rango ?? null,
  };
}
