import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { versionesDocumento } from "./documentos";
import { estadoEvaluacion, veredicto, type Veredicto } from "./enums";
import { proyectos } from "./proyectos";
import { requisitos } from "./requisitos";

/** Severidad de un riesgo detectado por el agente. */
export type SeveridadRiesgo = "alta" | "media" | "baja";

/**
 * Un riesgo detectado. Las evaluaciones anteriores a la votación guardaban
 * texto libre: quedaron sin requisito, sin severidad y sin conteo de corridas.
 */
export type RiesgoEvaluacion = {
  /** Código del requisito al que se ancla, o null si es general. */
  codigo: string | null;
  severidad: SeveridadRiesgo | null;
  descripcion: string;
  /** En cuántas corridas del agente apareció un riesgo sobre ese requisito. */
  corridas: number | null;
};

/** Cuántas corridas del agente dieron cada veredicto a un requisito. */
export type VotosVeredicto = Record<Veredicto, number>;

/** Un veredicto distinto al elegido por mayoría, con su justificación. */
export type DiscrepanciaVeredicto = { veredicto: Veredicto; justificacion: string; corridas: number };

/** Respuesta del evaluador a una comprobación del requisito. */
export type RespuestaComprobacion = "si" | "no" | "no_aplica";

/**
 * Una comprobación como quedó en la evaluación: la pregunta como era al
 * evaluar (el catálogo se edita) y la respuesta en que se basó el veredicto.
 */
export type ResultadoComprobacion = {
  id: string;
  pregunta: string;
  fuente: string;
  condicion: string | null;
  respuesta: RespuestaComprobacion;
  evidencia: string;
  /** Cuántas corridas dieron cada respuesta. null con una sola corrida. */
  votos: Record<RespuestaComprobacion, number> | null;
};

/** Una corrida del agente evaluador de completitud sobre un proyecto. */
export const evaluaciones = pgTable(
  "evaluaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoEvaluacion("estado").notNull().default("pendiente"),
    modelo: text("modelo"),
    /** Resumen ejecutivo generado por el agente. */
    resumen: text("resumen"),
    /** Riesgos detectados (p. ej. debilidades en la justificación por sismo). */
    riesgos: jsonb("riesgos").$type<RiesgoEvaluacion[]>().notNull().default(sql`'[]'::jsonb`),
    /**
     * Veces que el agente evaluó el expediente. Cada requisito queda con el
     * veredicto de la mayoría. Las evaluaciones anteriores tuvieron una sola.
     */
    corridas: integer("corridas").notNull().default(1),
    /**
     * Huella de todo lo que entró a la evaluación (modelo, prompt, catálogo,
     * proyecto y documentos). Si no cambió, volver a evaluar no se repite.
     * Null en las evaluaciones anteriores.
     */
    huella: text("huella"),
    /** Borrador de carta a la entidad solicitando los soportes faltantes. */
    cartaSolicitud: text("carta_solicitud"),
    error: text("error"),
    /** Documentos del expediente que no cupieron en la llamada y el agente no leyó. */
    documentosOmitidos: jsonb("documentos_omitidos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Piezas de la biblioteca de referencia que no cupieron en el presupuesto del modelo. */
    referenciaOmitida: jsonb("referencia_omitida").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    // Consumo, para calcular el costo por proyecto.
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),

    // Revisión humana (human-in-the-loop).
    iniciadaPor: usuario("iniciada_por"),
    revisadaPor: usuario("revisada_por"),
    revisadaEn: timestamp("revisada_en", { withTimezone: true }),
    comentarioRevision: text("comentario_revision"),

    finalizadaEn: timestamp("finalizada_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("evaluaciones_proyecto_idx").on(t.proyectoId, t.createdAt)],
).enableRLS();

/** Resultado de una evaluación para cada requisito del catálogo. */
export const resultadosRequisito = pgTable(
  "resultados_requisito",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    evaluacionId: uuid("evaluacion_id")
      .notNull()
      .references(() => evaluaciones.id, { onDelete: "cascade" }),
    requisitoId: uuid("requisito_id")
      .notNull()
      .references(() => requisitos.id, { onDelete: "restrict" }),
    /**
     * El requisito como era al evaluar: el catálogo se edita en la app y la
     * evaluación debe mostrar lo que se evaluó, no el nombre de hoy.
     */
    codigo: text("codigo").notNull(),
    nombre: text("nombre").notNull(),
    obligatorio: boolean("obligatorio").notNull(),
    veredicto: veredicto("veredicto").notNull(),
    justificacion: text("justificacion").notNull(),
    /** Nombres de los documentos del expediente que soportan el veredicto. */
    documentosSoporte: jsonb("documentos_soporte").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    accionRequerida: text("accion_requerida"),
    /** Votos de las corridas por veredicto. null en las evaluaciones de una sola corrida. */
    votos: jsonb("votos").$type<VotosVeredicto>(),
    /** Veredictos de las corridas que no coincidieron con la mayoría. Vacío si fue unánime. */
    discrepancias: jsonb("discrepancias").$type<DiscrepanciaVeredicto[]>().notNull().default(sql`'[]'::jsonb`),
    /** Respuestas a las comprobaciones del requisito. Vacío si no tenía o la evaluación es anterior a ellas. */
    comprobaciones: jsonb("comprobaciones").$type<ResultadoComprobacion[]>().notNull().default(sql`'[]'::jsonb`),
    ...timestamps,
  },
  (t) => [uniqueIndex("resultados_evaluacion_requisito_uq").on(t.evaluacionId, t.requisitoId)],
).enableRLS();

/**
 * Qué versión de cada documento leyó una evaluación. Permite abrir lo que se
 * evaluó y saber qué cambió desde entonces. Las evaluaciones anteriores a las
 * versiones no tienen filas.
 */
export const evaluacionVersiones = pgTable(
  "evaluacion_versiones",
  {
    evaluacionId: uuid("evaluacion_id")
      .notNull()
      .references(() => evaluaciones.id, { onDelete: "cascade" }),
    versionId: uuid("version_id")
      .notNull()
      .references(() => versionesDocumento.id, { onDelete: "cascade" }),
    /** Nombre del documento al evaluar: los soportes de los resultados lo citan así, y en Drive puede cambiar. */
    nombre: text("nombre").notNull(),
    /** Qué recibió el modelo en la primera corrida. Nulo para evaluaciones anteriores. */
    cobertura: text("cobertura", { enum: ["texto", "archivo", "lotes", "recortado", "omitido", "sin_texto", "referencia"] }),
    /** Indica si se envió contenido de esta versión, aunque fuera parcial. */
    leida: boolean("leida").notNull(),
  },
  (t) => [primaryKey({ columns: [t.evaluacionId, t.versionId] }), index("evaluacion_versiones_version_idx").on(t.versionId)],
).enableRLS();

export type Evaluacion = typeof evaluaciones.$inferSelect;
export type EvaluacionVersion = typeof evaluacionVersiones.$inferSelect;
export type ResultadoRequisito = typeof resultadosRequisito.$inferSelect;
