import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { usuario } from "./columnas";
import { hilos } from "./hilos";
import { ideaciones, type MensajeIdea } from "./ideaciones";

/** Lo que guarda un mensaje del hilo además de quién, cuándo y qué escribió (ver `MensajeIdea`). */
export type DatosMensajeHilo = Omit<MensajeIdea, "id" | "de" | "texto" | "en" | "autor" | "respondeA">;

/**
 * Un mensaje de un hilo. `ideacionId` es la versión de la idea sobre la que
 * se escribió: un hilo sigue de una versión a la siguiente. Null antes de que
 * haya una idea propuesta: el equipo le pregunta a Hugo por el expediente o la
 * norma antes de idear. Una respuesta de Hugo lleva en `respondeA` el mensaje
 * del equipo que contesta.
 */
export const mensajesHilo = pgTable(
  "mensajes_hilo",
  {
    id: uuid("id").primaryKey(),
    hiloId: uuid("hilo_id")
      .notNull()
      .references(() => hilos.id, { onDelete: "cascade" }),
    ideacionId: uuid("ideacion_id").references(() => ideaciones.id, { onDelete: "cascade" }),
    de: text("de").$type<MensajeIdea["de"]>().notNull(),
    respondeA: uuid("responde_a"),
    texto: text("texto").notNull(),
    /** Quién escribió, si fue el equipo. */
    autor: usuario("autor"),
    datos: jsonb("datos").$type<DatosMensajeHilo>().notNull().default({ ajuste: null }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mensajes_hilo_hilo_idx").on(t.hiloId, t.createdAt),
    index("mensajes_hilo_ideacion_idx").on(t.ideacionId, t.createdAt),
  ],
).enableRLS();

export type FilaMensajeHilo = typeof mensajesHilo.$inferSelect;

/** Un mensaje tal como lo usan el hilo y Hugo: el de siempre, con su hilo y la versión de la idea (null antes de idear). */
export type MensajeHilo = MensajeIdea & { hiloId: string; ideacionId: string | null };
