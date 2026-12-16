import { type AnyPgColumn, bigint, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { origenDocumento } from "./enums";
import { proyectos } from "./proyectos";

/**
 * Documentos del expediente de un proyecto (diagnóstico, soportes, certificados...).
 * El archivo está en sus versiones: reemplazarlo crea una versión nueva y
 * `versionActualId` apunta a la que leen los agentes. Eliminarlo lo marca con
 * `eliminadoEn` y lo saca del expediente, pero conserva las versiones que
 * citan las evaluaciones.
 */
export const documentos = pgTable(
  "documentos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    nombre: text("nombre").notNull(),
    /** Versión que leen los agentes y muestra el expediente. Null solo mientras se crea el documento. */
    versionActualId: uuid("version_actual_id").references((): AnyPgColumn => versionesDocumento.id, { onDelete: "set null" }),
    origen: origenDocumento("origen").notNull().default("manual"),
    /** Cuándo se quitó del expediente. Null mientras siga en él. */
    eliminadoEn: timestamp("eliminado_en", { withTimezone: true }),
    subidoPor: usuario("subido_por"),
    ...timestamps,
  },
  (t) => [index("documentos_proyecto_idx").on(t.proyectoId)],
).enableRLS();

/**
 * Cada archivo que tuvo un documento. Es inmutable: su archivo en Storage no
 * se sobrescribe, y no se borra mientras una evaluación lo cite.
 */
export const versionesDocumento = pgTable(
  "versiones_documento",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentoId: uuid("documento_id")
      .notNull()
      .references(() => documentos.id, { onDelete: "cascade" }),
    /** 1, 2, 3… dentro del documento. */
    numero: integer("numero").notNull(),
    /** Ruta en Supabase Storage: `<proyectoId>/<uuid>-<nombre>` */
    storagePath: text("storage_path").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    tamanoBytes: bigint("tamano_bytes", { mode: "number" }).notNull(),
    /**
     * SHA-256 del archivo, en hexadecimal. Lo calcula el navegador al subir y
     * lo confirma la extracción del texto. Null en versiones migradas cuyo
     * texto se extrajo antes de guardarlo.
     */
    sha256: text("sha256"),
    /** Quién la subió. Null si la generó Hugo o la trajo la sincronización con Drive. */
    creadaPor: usuario("creada_por"),
    ...timestamps,
  },
  (t) => [uniqueIndex("versiones_documento_numero_uq").on(t.documentoId, t.numero)],
).enableRLS();

export type Documento = typeof documentos.$inferSelect;
export type VersionDocumento = typeof versionesDocumento.$inferSelect;
