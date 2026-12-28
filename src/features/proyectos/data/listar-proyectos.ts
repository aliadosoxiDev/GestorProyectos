import "server-only";
import { and, count, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  certificados,
  documentos,
  ESTADOS_EVALUACION_VIGENTE,
  ESTADOS_FORMULACION_EN_PROCESO,
  ESTADOS_IDEACION_TRABAJANDO,
  evaluaciones,
  formatosLlenados,
  formulaciones,
  ideaciones,
  planesCertificados,
  presupuestos,
  proyectos,
  resultadosRequisito,
  type EstadoEvaluacion,
  type EstadoFormulacion,
  type EstadoIdeacion,
  type Veredicto,
} from "@/db/schema";
import {
  resolverActividadHugo,
  VIGENCIA_CERTIFICADOS_MS,
  VIGENCIA_CORRIDA_MS,
  VIGENCIA_FORMATOS_MS,
  VIGENCIA_PRESUPUESTO_MS,
} from "../domain/actividad-hugo";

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
  .where(and(eq(documentos.proyectoId, proyectos.id), isNull(documentos.eliminadoEn)))
  .orderBy(desc(documentos.createdAt))
  .limit(5);

const ultimaIdeacion = alias(ideaciones, "ultima_ideacion");
const ideacionActiva = (limite: Date) =>
  db
    .select({
      estado: sql<EstadoIdeacion | null>`case when ${or(
        and(inArray(ultimaIdeacion.estado, [...ESTADOS_IDEACION_TRABAJANDO]), gte(ultimaIdeacion.updatedAt, limite)),
        inArray(ultimaIdeacion.estado, ["esperando_respuestas", "esperando_revision"]),
      )} then ${ultimaIdeacion.estado} else null end`,
    })
    .from(ultimaIdeacion)
    .where(eq(ultimaIdeacion.proyectoId, proyectos.id))
    .orderBy(desc(ultimaIdeacion.createdAt))
    .limit(1);

const ultimaEvaluacionActiva = alias(evaluaciones, "ultima_evaluacion_activa");
const evaluacionActiva = db
  .select({
    estado: sql<EstadoEvaluacion | null>`case when ${inArray(ultimaEvaluacionActiva.estado, ["pendiente", "en_curso"])} then ${ultimaEvaluacionActiva.estado} else null end`,
  })
  .from(ultimaEvaluacionActiva)
  .where(eq(ultimaEvaluacionActiva.proyectoId, proyectos.id))
  .orderBy(desc(ultimaEvaluacionActiva.createdAt))
  .limit(1);

const ultimaFormulacion = alias(formulaciones, "ultima_formulacion");
const formulacionActiva = (limite: Date) =>
  db
    .select({
      estado: sql<EstadoFormulacion | null>`case when ${or(
        and(inArray(ultimaFormulacion.estado, [...ESTADOS_FORMULACION_EN_PROCESO]), gte(ultimaFormulacion.updatedAt, limite)),
        eq(ultimaFormulacion.estado, "esperando_revision"),
      )} then ${ultimaFormulacion.estado} else null end`,
    })
    .from(ultimaFormulacion)
    .where(eq(ultimaFormulacion.proyectoId, proyectos.id))
    .orderBy(desc(ultimaFormulacion.createdAt))
    .limit(1);

const llenandoFormatos = (limite: Date) =>
  sql<boolean>`exists(${db
    .select({ uno: sql`1` })
    .from(formatosLlenados)
    .where(
      and(
        eq(formatosLlenados.proyectoId, proyectos.id),
        inArray(formatosLlenados.estado, ["pendiente", "llenando"]),
        gte(formatosLlenados.updatedAt, limite),
      ),
    )})`.mapWith(Boolean);

const preparandoCertificados = (limite: Date) =>
  sql<boolean>`exists(${db
    .select({ uno: sql`1` })
    .from(planesCertificados)
    .where(
      and(
        eq(planesCertificados.proyectoId, proyectos.id),
        inArray(planesCertificados.estado, ["pendiente", "redactando"]),
        gte(planesCertificados.updatedAt, limite),
      ),
    )})`.mapWith(Boolean);

/** Los documentos que el equipo quitó del paquete no cuentan. */
const redactandoCertificados = (limite: Date) =>
  sql<boolean>`exists(${db
    .select({ uno: sql`1` })
    .from(certificados)
    .where(
      and(
        eq(certificados.proyectoId, proyectos.id),
        eq(certificados.descartado, false),
        inArray(certificados.estado, ["pendiente", "redactando"]),
        gte(certificados.updatedAt, limite),
      ),
    )})`.mapWith(Boolean);

/** Las filas de antes de `armandoDesde` se miden con su última actualización. */
const armandoPresupuesto = (limite: Date) =>
  sql<boolean>`exists(${db
    .select({ uno: sql`1` })
    .from(presupuestos)
    .where(
      and(
        eq(presupuestos.proyectoId, proyectos.id),
        eq(presupuestos.estado, "armando"),
        or(gte(presupuestos.armandoDesde, limite), and(isNull(presupuestos.armandoDesde), gte(presupuestos.updatedAt, limite))),
      ),
    )})`.mapWith(Boolean);

export async function listarProyectos(ahora = new Date()) {
  const limiteCorrida = new Date(ahora.getTime() - VIGENCIA_CORRIDA_MS);
  const limiteFormatos = new Date(ahora.getTime() - VIGENCIA_FORMATOS_MS);
  const limiteCertificados = new Date(ahora.getTime() - VIGENCIA_CERTIFICADOS_MS);
  const limitePresupuesto = new Date(ahora.getTime() - VIGENCIA_PRESUPUESTO_MS);

  const filas = await db
    .select({
      id: proyectos.id,
      nombre: proyectos.nombre,
      nombreCorto: proyectos.nombreCorto,
      bpin: proyectos.bpin,
      idMga: proyectos.idMga,
      entidad: proyectos.entidad,
      departamento: proyectos.departamento,
      municipios: proyectos.municipios,
      otrosTerritorios: proyectos.otrosTerritorios,
      radicadoEn: proyectos.radicadoEn,
      modalidad: proyectos.modalidad,
      opcion: proyectos.opcion,
      fase: proyectos.fase,
      color: proyectos.color,
      estado: proyectos.estado,
      updatedAt: proyectos.updatedAt,
      documentos: sql<number>`(${db.select({ n: count() }).from(documentos).where(and(eq(documentos.proyectoId, proyectos.id), isNull(documentos.eliminadoEn)))})`.mapWith(Number),
      documentosRecientes: sql<string[]>`coalesce((select json_agg(d.nombre) from (${documentosRecientes}) d), '[]'::json)`,
      // Misma base que el panel de evaluación: solo los requisitos que aplican.
      requisitosCumplen: contarResultados(["cumple"]),
      requisitosEvaluables: contarResultados(["cumple", "parcial", "no_cumple"]),
      ideacionActiva: sql<EstadoIdeacion | null>`(${ideacionActiva(limiteCorrida)})`,
      llenandoFormatos: llenandoFormatos(limiteFormatos),
      preparandoCertificados: preparandoCertificados(limiteCertificados),
      redactandoCertificados: redactandoCertificados(limiteCertificados),
      armandoPresupuesto: armandoPresupuesto(limitePresupuesto),
      evaluacionActiva: sql<EstadoEvaluacion | null>`(${evaluacionActiva})`,
      formulacionActiva: sql<EstadoFormulacion | null>`(${formulacionActiva(limiteCorrida)})`,
    })
    .from(proyectos)
    .orderBy(desc(proyectos.updatedAt));

  return filas.map(
    ({
      ideacionActiva: ideacion,
      llenandoFormatos: formatos,
      preparandoCertificados: preparando,
      redactandoCertificados: redactando,
      armandoPresupuesto: armando,
      evaluacionActiva: evaluacion,
      formulacionActiva: formulacion,
      ...proyecto
    }) => ({
      ...proyecto,
      actividadHugo: resolverActividadHugo({
        estadoProyecto: proyecto.estado,
        ideacion,
        llenandoFormatos: formatos,
        preparandoCertificados: preparando,
        redactandoCertificados: redactando,
        armandoPresupuesto: armando,
        evaluacion,
        formulacion,
      }),
    }),
  );
}
