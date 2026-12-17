import { sql } from "drizzle-orm";
import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentos } from "./documentos";
import { estadoFormato } from "./enums";
import { ideaciones } from "./ideaciones";
import { proyectos } from "./proyectos";

/**
 * Un formato de la ART (plantilla de la biblioteca de referencia) que Hugo
 * diligencia para el expediente con la idea aprobada. Una fila por formato y
 * proyecto: volver a llenarlo reemplaza el documento anterior.
 */
export const formatosLlenados = pgTable(
  "formatos_llenados",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    /** Id del formato en la biblioteca de referencia (ver `features/formatos/domain/catalogo.ts`). */
    formato: text("formato").notNull(),
    /** Idea aprobada con que se llenó. */
    ideacionId: uuid("ideacion_id").references(() => ideaciones.id, { onDelete: "set null" }),
    estado: estadoFormato("estado").notNull().default("pendiente"),
    /** Documento que quedó en el expediente. Null si aún no termina o alguien lo quitó. */
    documentoId: uuid("documento_id").references(() => documentos.id, { onDelete: "set null" }),
    /** Lo que Hugo no pudo llenar con una fuente y el equipo debe completar. Vacío: el formato quedó completo. */
    pendientes: jsonb("pendientes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** Campos que Hugo llenó. */
    llenados: integer("llenados").notNull().default(0),
    error: text("error"),
    modelo: text("modelo"),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    finalizadoEn: timestamp("finalizado_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("formatos_llenados_proyecto_formato_idx").on(t.proyectoId, t.formato)],
).enableRLS();

export type FormatoLlenado = typeof formatosLlenados.$inferSelect;
