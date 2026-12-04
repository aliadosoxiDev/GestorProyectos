import { index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import type { UIMessage } from "ai";
import { timestamps, usuario } from "./columnas";
import { rolMensaje } from "./enums";
import { proyectos } from "./proyectos";

/**
 * Conversación de una persona con el asistente. Con proyecto, es sobre su
 * expediente. Sin proyecto, es el chat de cartera de la página de inicio.
 * Cada persona ve solo las suyas.
 */
export const conversaciones = pgTable(
  "conversaciones",
  {
    /** Lo genera el navegador al abrir una conversación nueva (ver features/chat). */
    id: uuid("id").primaryKey(),
    /** Null en las conversaciones de cartera, que no son de un proyecto. */
    proyectoId: uuid("proyecto_id").references(() => proyectos.id, { onDelete: "cascade" }),
    usuarioId: usuario("usuario_id"),
    /** La primera pregunta, recortada: sirve de título en un historial. */
    titulo: text("titulo"),
    ...timestamps,
  },
  (t) => [index("conversaciones_proyecto_usuario_idx").on(t.proyectoId, t.usuarioId, t.updatedAt)],
).enableRLS();

/** Un mensaje de la conversación, guardado en el formato `UIMessage` del AI SDK. */
export const mensajesChat = pgTable(
  "mensajes_chat",
  {
    /** Id del `UIMessage` (lo generan useChat o el servidor). */
    id: text("id").primaryKey(),
    conversacionId: uuid("conversacion_id")
      .notNull()
      .references(() => conversaciones.id, { onDelete: "cascade" }),
    rol: rolMensaje("rol").notNull(),
    partes: jsonb("partes").$type<UIMessage["parts"]>().notNull(),
    /** Modelo que respondió (solo en respuestas). */
    modelo: text("modelo"),

    // Consumo de la respuesta, para calcular el costo del chat.
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("mensajes_chat_conversacion_idx").on(t.conversacionId, t.createdAt)],
).enableRLS();

export type Conversacion = typeof conversaciones.$inferSelect;
export type MensajeChat = typeof mensajesChat.$inferSelect;
