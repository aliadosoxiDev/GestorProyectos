import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { usuario } from "./columnas";
import { hilos, type DatosMensajeFase, type MensajeFase } from "./hilos";
import { ideaciones } from "./ideaciones";

/**
 * Un mensaje de un hilo de cualquier etapa. En Ideación lleva la versión de la
 * idea sobre la que se escribió. Los de Ideación de antes están en `mensajes_hilo`.
 */
export const mensajesFase = pgTable(
  "mensajes_fase",
  {
    id: uuid("id").primaryKey(),
    hiloId: uuid("hilo_id")
      .notNull()
      .references(() => hilos.id, { onDelete: "cascade" }),
    de: text("de").$type<MensajeFase["de"]>().notNull(),
    /** Null fuera de Ideación y antes de que haya una idea. */
    ideacionId: uuid("ideacion_id").references(() => ideaciones.id, { onDelete: "set null" }),
    respondeA: uuid("responde_a"),
    texto: text("texto").notNull(),
    autor: usuario("autor"),
    datos: jsonb("datos").$type<DatosMensajeFase>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mensajes_fase_hilo_idx").on(t.hiloId, t.createdAt),
    index("mensajes_fase_ideacion_idx").on(t.ideacionId, t.createdAt),
  ],
).enableRLS();

export type FilaMensajeFase = typeof mensajesFase.$inferSelect;
