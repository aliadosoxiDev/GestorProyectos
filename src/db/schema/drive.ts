import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { documentos } from "./documentos";
import { estadoArchivoDrive, estadoCarpetaDrive } from "./enums";
import { proyectos } from "./proyectos";

/** Un archivo de la carpeta que no se copió al expediente, con el motivo. */
export type ArchivoOmitidoDrive = {
  ruta: string;
  motivo: string;
  /** Es una copia de otro o un archivo de sistema: el equipo no tiene que hacer nada. */
  sinImportancia?: true;
  /** La descarga falló: las revisiones automáticas no la repiten hasta esa fecha, salvo que el archivo cambie. */
  fallo?: { archivoId: string; version: string; reintentarDesde: string };
  /** No es un archivo omitido: cuántos no aparecieron y se vuelven a buscar antes de darlos por borrados, y hasta cuándo. */
  comprobando?: { archivos: number; hasta: string };
  /** No es un archivo omitido: cuántos faltan por copiar en las tandas que siguen de una carpeta grande. */
  porCopiar?: number;
};

/**
 * Carpeta de Google Drive vinculada a un proyecto. Su contenido se copia al
 * expediente en un solo sentido (Drive hacia el gestor). Una por proyecto.
 */
export const carpetasDrive = pgTable("carpetas_drive", {
  id: uuid("id").primaryKey().defaultRandom(),
  proyectoId: uuid("proyecto_id")
    .notNull()
    .unique()
    .references(() => proyectos.id, { onDelete: "cascade" }),
  /** Id de la carpeta en Drive (el que va en su enlace). */
  carpetaId: text("carpeta_id").notNull(),
  nombre: text("nombre").notNull(),
  estado: estadoCarpetaDrive("estado").notNull().default("activa"),
  /** Cuándo terminó de copiarse la carpeta completa. Las tandas intermedias de una carpeta grande no cuentan. */
  ultimaSincronizacion: timestamp("ultima_sincronizacion", { withTimezone: true }),
  /** Por qué falló la última sincronización. Null si terminó bien. */
  ultimoError: text("ultimo_error"),
  /** Archivos que la última sincronización no copió (tipo no admitido, muy pesados…). */
  omitidos: jsonb("omitidos").$type<ArchivoOmitidoDrive[]>().notNull().default(sql`'[]'::jsonb`),
  vinculadaPor: usuario("vinculada_por"),
  ...timestamps,
}).enableRLS();

/**
 * Cada archivo de la carpeta que se copió al expediente y el documento que
 * creó. Si el equipo quita el documento del expediente, la fila queda sin
 * documento para que la sincronización no lo vuelva a traer.
 */
export const archivosDrive = pgTable(
  "archivos_drive",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    /** Null si el equipo lo quitó del expediente: no se vuelve a copiar. */
    documentoId: uuid("documento_id")
      .unique()
      .references(() => documentos.id, { onDelete: "set null" }),
    /** Id del archivo en Drive. */
    archivoId: text("archivo_id").notNull(),
    /** Ruta dentro de la carpeta vinculada, con las subcarpetas separadas por `/`. */
    ruta: text("ruta").notNull(),
    /** Campo `version` de Drive: crece con cada cambio del archivo. */
    versionDrive: text("version_drive").notNull(),
    /** MD5 que da Drive. Solo en archivos binarios: los de Google se exportan y no tienen. */
    md5: text("md5"),
    estado: estadoArchivoDrive("estado").notNull().default("activo"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("archivos_drive_proyecto_archivo_uq").on(t.proyectoId, t.archivoId),
    index("archivos_drive_proyecto_idx").on(t.proyectoId),
  ],
).enableRLS();

export type CarpetaDrive = typeof carpetasDrive.$inferSelect;
export type ArchivoDrive = typeof archivosDrive.$inferSelect;
