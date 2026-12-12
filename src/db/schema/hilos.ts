import { sql } from "drizzle-orm";
import { boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { faseHilo } from "./enums";
import { ideaciones, type MensajeIdea } from "./ideaciones";
import { proyectos } from "./proyectos";

/**
 * Un hilo de trabajo con el agente de una fase, como los chats de un proyecto
 * de Claude. Los hilos son del equipo, no de una persona: todos los ven y
 * escriben en ellos, y todos trabajan sobre la misma ficha. El principal
 * reúne además las corridas del agente (en ideación, cada vez que se idea).
 */
export const hilos = pgTable(
  "hilos",
  {
    /** Lo genera el navegador al abrir un hilo nuevo, o el servidor para el principal. */
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    fase: faseHilo("fase").notNull(),
    /** El primer mensaje recortado, o el nombre fijo del principal. */
    titulo: text("titulo").notNull(),
    principal: boolean("principal").notNull().default(false),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [
    index("hilos_proyecto_fase_idx").on(t.proyectoId, t.fase, t.updatedAt),
    uniqueIndex("hilos_principal_idx").on(t.proyectoId, t.fase).where(sql`${t.principal}`),
  ],
).enableRLS();

/** Lo que guarda un mensaje del hilo además de quién, cuándo y qué escribió (ver `MensajeIdea`). */
export type DatosMensajeHilo = Omit<MensajeIdea, "id" | "de" | "texto" | "en" | "autor" | "respondeA">;

/**
 * Un mensaje de un hilo. `ideacionId` es la versión de la idea sobre la que
 * se escribió: un hilo sigue de una versión a la siguiente. Una respuesta de
 * Hugo lleva en `respondeA` el mensaje del equipo que contesta.
 */
export const mensajesHilo = pgTable(
  "mensajes_hilo",
  {
    id: uuid("id").primaryKey(),
    hiloId: uuid("hilo_id")
      .notNull()
      .references(() => hilos.id, { onDelete: "cascade" }),
    ideacionId: uuid("ideacion_id")
      .notNull()
      .references(() => ideaciones.id, { onDelete: "cascade" }),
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

export type Hilo = typeof hilos.$inferSelect;
export type FilaMensajeHilo = typeof mensajesHilo.$inferSelect;

/** Un mensaje tal como lo usan el hilo y Hugo: el de siempre, con su hilo y la versión de la idea. */
export type MensajeHilo = MensajeIdea & { hiloId: string; ideacionId: string };
