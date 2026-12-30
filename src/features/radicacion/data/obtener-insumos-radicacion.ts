import "server-only";
import { expedienteMga } from "@/features/mga/data/expediente-mga";
import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import {
  documentos,
  evaluaciones,
  excepcionesRadicacion,
  formulaciones,
  observacionesRadicacion,
  ideaciones,
  modelosMga,
  presupuestos,
  proyectos,
  requisitos,
  resultadosRequisito,
} from "@/db/schema";
import { contarCambiosPendientes } from "@/features/alcance/data/contar-cambios-pendientes";
import { obtenerAtrasados } from "@/features/alcance/data/obtener-atrasados";
import { obtenerProductosDnp } from "@/features/mga/data/obtener-productos-dnp";
import { codigosDnp } from "@/features/mga/domain/coherencia";
import { listarParametrosEvaluacion } from "@/features/evaluacion-economica/data/listar-parametros-evaluacion";
import type { InsumosQueFalta } from "../domain/que-falta";

/**
 * Lo que revisan los controles de radicación y `queFalta`: la última
 * formulación, la última evaluación con sus obligatorios que no cumplen (con
 * desde cuándo se exigen y la excepción vigente, si la tienen), el
 * presupuesto, el costo estimado de la idea aprobada, la última ideación,
 * cuántos documentos tiene el expediente y el modelo MGA. Null si el proyecto
 * no existe.
 */
export async function obtenerInsumosRadicacion(proyectoId: string): Promise<InsumosQueFalta | null> {
  const [proyecto, formulacion, evaluacion, presupuesto, idea, ultimaIdea, [expediente], modelo, porConfirmar, atrasados] = await Promise.all([
    db.query.proyectos.findFirst({
      where: eq(proyectos.id, proyectoId),
      columns: { estado: true, modalidad: true, opcion: true, fase: true, lineaInversion: true, tipologia: true, departamento: true, municipios: true, otrosTerritorios: true },
    }),
    db.query.formulaciones.findFirst({
      where: eq(formulaciones.proyectoId, proyectoId),
      orderBy: [detenidasAlFinal(formulaciones), desc(formulaciones.createdAt)],
      columns: { estado: true, edicionesDocumento: true, pdfDeEdicion: true, validacion: true },
    }),
    db.query.evaluaciones.findFirst({
      where: eq(evaluaciones.proyectoId, proyectoId),
      orderBy: [detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt)],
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
    db.query.ideaciones.findFirst({
      where: eq(ideaciones.proyectoId, proyectoId),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { estado: true, validacion: true },
    }),
    db
      .select({ n: count() })
      .from(documentos)
      .where(and(eq(documentos.proyectoId, proyectoId), isNull(documentos.eliminadoEn), isNotNull(documentos.versionActualId))),
    db.query.modelosMga.findFirst({ where: eq(modelosMga.proyectoId, proyectoId), columns: { modelo: true } }),
    contarCambiosPendientes(proyectoId),
    obtenerAtrasados(proyectoId),
  ]);
  if (!proyecto) return null;

  const catalogoDnp = await obtenerProductosDnp(modelo ? codigosDnp(modelo.modelo) : []);
  const [incumplidos, excepciones, observaciones, parametrosEvaluacion] = await Promise.all([
    evaluacion
      ? db
          .select({
            requisitoId: resultadosRequisito.requisitoId,
            codigo: resultadosRequisito.codigo,
            nombre: resultadosRequisito.nombre,
            exigibleDesde: requisitos.exigibleDesde,
            verificaCon: requisitos.verificaCon,
            responsable: requisitos.responsable,
            exceptuable: requisitos.exceptuable,
          })
          .from(resultadosRequisito)
          .innerJoin(requisitos, eq(requisitos.id, resultadosRequisito.requisitoId))
          .where(
            and(
              eq(resultadosRequisito.evaluacionId, evaluacion.id),
              eq(resultadosRequisito.obligatorio, true),
              eq(resultadosRequisito.veredicto, "no_cumple"),
            ),
          )
          .orderBy(resultadosRequisito.codigo)
      : [],
    db
      .select({ id: excepcionesRadicacion.id, requisitoId: excepcionesRadicacion.requisitoId, motivo: excepcionesRadicacion.motivo })
      .from(excepcionesRadicacion)
      .where(and(eq(excepcionesRadicacion.proyectoId, proyectoId), isNull(excepcionesRadicacion.retiradaEn))),
    db
      .select({ emisor: observacionesRadicacion.emisor, plazo: observacionesRadicacion.plazo, respondidaEn: observacionesRadicacion.respondidaEn })
      .from(observacionesRadicacion)
      .where(eq(observacionesRadicacion.proyectoId, proyectoId)),
    listarParametrosEvaluacion(),
  ]);

  return {
    estado: proyecto.estado,
    proyecto: {
      modalidad: proyecto.modalidad,
      opcion: proyecto.opcion,
      fase: proyecto.fase,
      lineaInversion: proyecto.lineaInversion,
      tipologia: proyecto.tipologia,
      departamento: proyecto.departamento,
      municipios: proyecto.municipios,
      otrosTerritorios: proyecto.otrosTerritorios,
    },
    formulacion: formulacion ?? null,
    evaluacion: evaluacion
      ? {
          estado: evaluacion.estado,
          obligatoriosIncumplidos: incumplidos.map((r) => {
            const excepcion = excepciones.find((e) => e.requisitoId === r.requisitoId);
            return { ...r, excepcion: excepcion ? { id: excepcion.id, motivo: excepcion.motivo } : null };
          }),
        }
      : null,
    presupuesto: presupuesto ?? null,
    costoEstimado: idea?.perfil?.costoEstimado?.rango ?? null,
    idea: ultimaIdea ? { estado: ultimaIdea.estado, validacion: ultimaIdea.validacion ? { pasa: ultimaIdea.validacion.pasa } : null } : null,
    documentos: expediente?.n ?? 0,
    alcance: { porConfirmar, atrasadas: atrasados.map((a) => a.pieza) },
    modelo: modelo?.modelo ?? null,
    soportes: await expedienteMga(proyectoId),
    catalogoDnp,
    observaciones,
    parametrosEvaluacion,
  };
}
