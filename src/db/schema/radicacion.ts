import { date, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { emisorObservacion } from "./enums";
import { versionesModeloMga } from "./modelos-mga";
import { proyectos } from "./proyectos";
import { requisitos } from "./requisitos";

/**
 * Excepción interna justificada a un requisito para declarar el proyecto
 * listo. Solo la admite un requisito `exceptuable`: lo obligatorio por la
 * norma no se exceptúa. Se retira y no se borra, para que quede quién la
 * pidió y por qué.
 */
export const excepcionesRadicacion = pgTable(
  "excepciones_radicacion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    requisitoId: uuid("requisito_id")
      .notNull()
      .references(() => requisitos.id, { onDelete: "restrict" }),
    /** El código del requisito al registrarla: el catálogo se edita. */
    codigo: text("codigo").notNull(),
    motivo: text("motivo").notNull(),
    registradaPor: usuario("registrada_por"),
    registradaEn: timestamp("registrada_en", { withTimezone: true }).notNull().defaultNow(),
    retiradaPor: usuario("retirada_por"),
    retiradaEn: timestamp("retirada_en", { withTimezone: true }),
  },
  (t) => [index("excepciones_radicacion_proyecto_idx").on(t.proyectoId)],
).enableRLS();

/**
 * Una observación de la ART o del ministerio sobre un proyecto radicado, con
 * su plazo y la respuesta del equipo. Responder toma una foto del modelo MGA
 * con que se respondió.
 */
export const observacionesRadicacion = pgTable(
  "observaciones_radicacion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    emisor: emisorObservacion("emisor").notNull(),
    /** La entidad o dependencia, p. ej. "Ministerio de Educación". */
    entidad: text("entidad"),
    texto: text("texto").notNull(),
    recibidaEl: date("recibida_el").notNull(),
    /** Fecha límite para responder, si la dieron. */
    plazo: date("plazo"),
    respuesta: text("respuesta"),
    respondidaPor: usuario("respondida_por"),
    respondidaEn: timestamp("respondida_en", { withTimezone: true }),
    /** La foto del modelo tomada al responder. */
    versionModeloId: uuid("version_modelo_id").references(() => versionesModeloMga.id, { onDelete: "set null" }),
    registradaPor: usuario("registrada_por"),
    ...timestamps,
  },
  (t) => [index("observaciones_radicacion_proyecto_idx").on(t.proyectoId)],
).enableRLS();

export type ExcepcionRadicacion = typeof excepcionesRadicacion.$inferSelect;
export type ObservacionRadicacion = typeof observacionesRadicacion.$inferSelect;
