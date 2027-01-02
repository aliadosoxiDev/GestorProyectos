import { bigint, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { documentos } from "./documentos";
import { estadoTexto } from "./enums";
import { hilos } from "./hilos";
import { proyectos } from "./proyectos";

/**
 * Archivos que el equipo le muestra a Hugo en un chat sin ponerlos en el
 * expediente: un borrador, un pantallazo, un cuadro para comparar. No son
 * soportes: no los leen la evaluación ni los agentes, solo Hugo en ese hilo.
 * Uno pasa al expediente si una persona lo pide, y ahí queda como copia.
 */
export const adjuntosChat = pgTable(
  "adjuntos_chat",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    /** Null mientras el mensaje no se ha enviado. */
    hiloId: uuid("hilo_id").references(() => hilos.id, { onDelete: "cascade" }),
    /** El mensaje de `mensajes_fase` con que se envió. Null si nunca se envió: se borra al día siguiente. */
    mensajeId: uuid("mensaje_id"),
    nombre: text("nombre").notNull(),
    /** Ruta en el almacén: `<proyectoId>/chat/<uuid>-<nombre>`. */
    storagePath: text("storage_path").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    tamanoBytes: bigint("tamano_bytes", { mode: "number" }).notNull(),
    sha256: text("sha256"),
    /** Null mientras no se haya leído. Una imagen que el modelo ve directamente se queda así. */
    estado: estadoTexto("estado"),
    paginas: integer("paginas").notNull().default(0),
    texto: text("texto"),
    /** El documento del expediente que salió de este archivo, si alguien lo pasó. */
    documentoId: uuid("documento_id").references(() => documentos.id, { onDelete: "set null" }),
    subidoPor: usuario("subido_por"),
    ...timestamps,
  },
  (t) => [index("adjuntos_chat_hilo_idx").on(t.hiloId, t.createdAt), index("adjuntos_chat_proyecto_idx").on(t.proyectoId)],
).enableRLS();

export type AdjuntoChat = typeof adjuntosChat.$inferSelect;
