import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/* -------------------------------------------------------------------------- */
/*                                   Enums                                    */
/* -------------------------------------------------------------------------- */

/** Línea de trabajo. Primera fase: Obras por Impuestos para la Reconstrucción. */
export const modalidad = pgEnum("modalidad", ["oxi_reconstruccion", "oxi_tradicional"]);

export const estadoProyecto = pgEnum("estado_proyecto", [
  "borrador",
  "en_evaluacion",
  "en_formulacion",
  "en_revision",
  "listo",
  "radicado",
  "aprobado",
  "rechazado",
]);

export const estadoEvaluacion = pgEnum("estado_evaluacion", [
  "pendiente",
  "en_curso",
  "esperando_revision",
  "aprobada",
  "rechazada",
  "fallida",
]);

export const veredicto = pgEnum("veredicto", ["cumple", "parcial", "no_cumple", "no_aplica"]);

/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const usuario = (nombre: string) => uuid(nombre).references(() => authUsers.id, { onDelete: "set null" });

/* -------------------------------------------------------------------------- */
/*                                   Tablas                                   */
/* -------------------------------------------------------------------------- */

/**
 * Todas las tablas tienen RLS activado y SIN políticas: nadie puede leerlas
 * con la llave pública de Supabase. El acceso a datos pasa siempre por el
 * servidor (Drizzle), que valida la sesión antes de consultar.
 */

export const proyectos = pgTable(
  "proyectos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    /** Entidad territorial que presenta el proyecto (gobernación, municipio...). */
    entidad: text("entidad").notNull(),
    departamento: text("departamento"),
    municipio: text("municipio"),
    modalidad: modalidad("modalidad").notNull().default("oxi_reconstruccion"),
    estado: estadoProyecto("estado").notNull().default("borrador"),
    descripcion: text("descripcion"),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [index("proyectos_estado_idx").on(t.estado)],
).enableRLS();

/** Documentos del expediente de un proyecto (diagnóstico, soportes, certificados...). */
export const documentos = pgTable(
  "documentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    nombre: text("nombre").notNull(),
    /** Ruta en Supabase Storage: `<proyectoId>/<uuid>-<nombre>` */
    storagePath: text("storage_path").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    tamanoBytes: bigint("tamano_bytes", { mode: "number" }).notNull(),
    subidoPor: usuario("subido_por"),
    ...timestamps,
  },
  (t) => [index("documentos_proyecto_idx").on(t.proyectoId)],
).enableRLS();

/**
 * Catálogo de requisitos por modalidad (p. ej. la matriz de 32 requisitos).
 * Se carga desde `data/requisitos/*.json` con `pnpm db:seed`.
 */
export const requisitos = pgTable(
  "requisitos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    modalidad: modalidad("modalidad").notNull(),
    codigo: text("codigo").notNull(),
    nombre: text("nombre").notNull(),
    descripcion: text("descripcion").notNull(),
    categoria: text("categoria").notNull(),
    obligatorio: boolean("obligatorio").notNull().default(true),
    /** Entidad que expide el soporte (municipio, UNGRD, ministerio...). */
    responsable: text("responsable"),
    orden: integer("orden").notNull().default(0),
    activo: boolean("activo").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("requisitos_modalidad_codigo_uq").on(t.modalidad, t.codigo)],
).enableRLS();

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
    riesgos: jsonb("riesgos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Borrador de carta a la entidad solicitando los soportes faltantes. */
    cartaSolicitud: text("carta_solicitud"),
    error: text("error"),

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
    veredicto: veredicto("veredicto").notNull(),
    justificacion: text("justificacion").notNull(),
    /** Nombres de los documentos del expediente que soportan el veredicto. */
    documentosSoporte: jsonb("documentos_soporte").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    accionRequerida: text("accion_requerida"),
    ...timestamps,
  },
  (t) => [uniqueIndex("resultados_evaluacion_requisito_uq").on(t.evaluacionId, t.requisitoId)],
).enableRLS();

/* -------------------------------------------------------------------------- */
/*                                 Relaciones                                 */
/* -------------------------------------------------------------------------- */

export const proyectosRelations = relations(proyectos, ({ many }) => ({
  documentos: many(documentos),
  evaluaciones: many(evaluaciones),
}));

export const documentosRelations = relations(documentos, ({ one }) => ({
  proyecto: one(proyectos, { fields: [documentos.proyectoId], references: [proyectos.id] }),
}));

export const evaluacionesRelations = relations(evaluaciones, ({ one, many }) => ({
  proyecto: one(proyectos, { fields: [evaluaciones.proyectoId], references: [proyectos.id] }),
  resultados: many(resultadosRequisito),
}));

export const resultadosRequisitoRelations = relations(resultadosRequisito, ({ one }) => ({
  evaluacion: one(evaluaciones, {
    fields: [resultadosRequisito.evaluacionId],
    references: [evaluaciones.id],
  }),
  requisito: one(requisitos, { fields: [resultadosRequisito.requisitoId], references: [requisitos.id] }),
}));

export const requisitosRelations = relations(requisitos, ({ many }) => ({
  resultados: many(resultadosRequisito),
}));

/* -------------------------------------------------------------------------- */
/*                                   Tipos                                    */
/* -------------------------------------------------------------------------- */

export type Proyecto = typeof proyectos.$inferSelect;
export type NuevoProyecto = typeof proyectos.$inferInsert;
export type Documento = typeof documentos.$inferSelect;
export type Requisito = typeof requisitos.$inferSelect;
export type Evaluacion = typeof evaluaciones.$inferSelect;
export type ResultadoRequisito = typeof resultadosRequisito.$inferSelect;
export type Modalidad = (typeof modalidad.enumValues)[number];
export type Veredicto = (typeof veredicto.enumValues)[number];
