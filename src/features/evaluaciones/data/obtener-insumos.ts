import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { criteriosLinea, presupuestos, proyectos, requisitos } from "@/db/schema";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { catalogoDe } from "@/features/catalogos/clasificacion";

/**
 * Lo que necesita el agente evaluador: el proyecto, el catálogo activo de su
 * modalidad, opción de vinculación y fase, los metadatos del expediente y el presupuesto y el cronograma armados en
 * Estructuración, o null si nadie los ha armado. También los criterios
 * aprobados de su línea de inversión, o null si no hay,
 * y el alcance que confirmó el equipo, o null si no ha confirmado ninguno.
 * Devuelve null si el proyecto no existe.
 */
export async function obtenerInsumos(proyectoId: string, medirUtf16 = false) {
  const proyecto = await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) });
  if (!proyecto) return null;
  const clasificacion = catalogoDe(proyecto);
  // `solicitarEvaluacion` ya lo impide: un proyecto en ideación no se evalúa.
  if (!clasificacion || !proyecto.entidad) throw new Error(`El proyecto ${proyectoId} no tiene clasificación normativa ni entidad beneficiaria`);

  const [catalogo, docs, presupuesto, criterios, alcance] = await Promise.all([
    db.query.requisitos.findMany({
      where: and(
        eq(requisitos.modalidad, clasificacion.modalidad),
        eq(requisitos.opcion, clasificacion.opcion),
        eq(requisitos.fase, clasificacion.fase),
        eq(requisitos.activo, true),
      ),
      orderBy: [asc(requisitos.orden), asc(requisitos.codigo)],
    }),
    expedienteConMetadatos(proyectoId, { medirUtf16, conInicio: false }),
    db.query.presupuestos.findFirst({
      where: eq(presupuestos.proyectoId, proyectoId),
      columns: { presupuesto: true, cronograma: true },
    }),
    proyecto.lineaInversion
      ? db.query.criteriosLinea.findFirst({ where: eq(criteriosLinea.linea, proyecto.lineaInversion), columns: { contenido: true } })
      : undefined,
    obtenerAlcanceConfirmado(proyectoId),
  ]);

  return {
    proyecto: { ...proyecto, ...clasificacion, entidad: proyecto.entidad },
    requisitos: catalogo,
    documentos: docs,
    // Mientras Hugo arma por primera vez la fila existe sin presupuesto.
    presupuesto: presupuesto?.presupuesto ? { presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma } : null,
    criterios: criterios?.contenido ?? null,
    alcance,
  };
}
