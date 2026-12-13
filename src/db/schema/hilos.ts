import { sql } from "drizzle-orm";
import { boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { faseHilo } from "./enums";
import type { ResultadoRequisito } from "./evaluaciones";
import type { CapituloDocumento } from "./formulaciones";
import { ideaciones, type MensajeIdea, type OpcionHilo, type PasoHugo } from "./ideaciones";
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

/**
 * Lo que Hugo puede lanzar desde un hilo de Estructuración o Formulación. Lo
 * lanza el código después de guardar la respuesta, nunca la herramienta.
 */
export type AccionFase = "evaluar" | "armar_presupuesto" | "redactar";

/** Lo que Hugo dejó lanzado (o no) con un mensaje del hilo. */
export type AccionMensajeFase = {
  tipo: AccionFase;
  /** Lo que el equipo pidió que tenga en cuenta, si aplica (en la redacción). */
  indicaciones: string | null;
  /** La evaluación se repite aunque nada haya cambiado desde la anterior. */
  forzar?: boolean;
  /** Null mientras se lanza. `false` con `motivo` si no se pudo lanzar. */
  lanzada: boolean | null;
  motivo?: string;
};

/** Una herramienta que usó Hugo en un hilo de Estructuración o Formulación. */
export type PasoAgente =
  | PasoHugo
  /** Leyó un documento del expediente. */
  | { tipo: "expediente"; documento: string }
  /** Leyó un capítulo del documento técnico. */
  | { tipo: "capitulo"; capitulo: string }
  /** Leyó el detalle de requisitos de la evaluación. */
  | { tipo: "requisitos"; codigos: string[] }
  /** Dejó lista una acción para lanzar al terminar. */
  | { tipo: "accion"; accion: AccionFase }
  /** Cambió un capítulo del documento o corrigió un requisito de la evaluación. */
  | { tipo: "cambio"; que: string };

/** Lo que Hugo puede corregir del resultado de un requisito. */
export type ResultadoCorregible = Pick<ResultadoRequisito, "veredicto" | "justificacion" | "accionRequerida" | "documentosSoporte">;

/**
 * Un cambio de Hugo en su sitio, con el antes para deshacerlo: un capítulo
 * entero del documento técnico en revisión, o el resultado de un requisito de
 * la evaluación en revisión.
 */
export type EdicionFase =
  | {
      tipo: "capitulo";
      formulacionId: string;
      capitulo: string;
      antes: CapituloDocumento;
      despues: CapituloDocumento;
      /** Los fragmentos que cambiaron, para mostrar el antes y el después sin el capítulo entero. */
      fragmentos: { antes: string | null; despues: string | null }[];
    }
  | { tipo: "requisito"; evaluacionId: string; codigo: string; nombre: string; antes: ResultadoCorregible; despues: ResultadoCorregible };

/** Lo que hizo Hugo para contestar un mensaje de un hilo de fase. */
export type TrabajoFase = {
  pasos: PasoAgente[];
  paginas: { url: string; titulo: string | null }[];
};

/**
 * Un mensaje de un hilo de Estructuración o Formulación: lo que escribió el
 * equipo y lo que contestó Hugo, con lo que buscó, las respuestas que sugiere
 * y la acción que lanzó, si lanzó una.
 */
export type MensajeFase = {
  id: string;
  hiloId: string;
  de: "equipo" | "hugo";
  texto: string;
  /** Fecha ISO. */
  en: string;
  /** Quién escribió, si fue el equipo. */
  autor: string | null;
  /** En una respuesta de Hugo, el mensaje del equipo que contesta. */
  respondeA: string | null;
  opciones?: OpcionHilo[];
  trabajo?: TrabajoFase;
  accion?: AccionMensajeFase;
  /** Lo que Hugo cambió en su sitio con esta respuesta. */
  edicion?: EdicionFase[];
  /** El equipo deshizo los cambios de `edicion`: cuándo (fecha ISO) y quién. */
  deshecha?: { en: string; por: string };
  /** Hugo no pudo responder. */
  error?: boolean;
};

/** Lo que guarda un mensaje de fase además de las columnas propias. */
export type DatosMensajeFase = Pick<MensajeFase, "opciones" | "trabajo" | "accion" | "edicion" | "deshecha" | "error">;

/**
 * Un mensaje de un hilo de Estructuración o Formulación. Va aparte de
 * `mensajes_hilo` porque esos hilos no cuelgan de una versión de la idea:
 * trabajan sobre la evaluación, el presupuesto y el documento técnico vigentes.
 */
export const mensajesFase = pgTable(
  "mensajes_fase",
  {
    id: uuid("id").primaryKey(),
    hiloId: uuid("hilo_id")
      .notNull()
      .references(() => hilos.id, { onDelete: "cascade" }),
    de: text("de").$type<MensajeFase["de"]>().notNull(),
    respondeA: uuid("responde_a"),
    texto: text("texto").notNull(),
    autor: usuario("autor"),
    datos: jsonb("datos").$type<DatosMensajeFase>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mensajes_fase_hilo_idx").on(t.hiloId, t.createdAt)],
).enableRLS();

export type FilaMensajeFase = typeof mensajesFase.$inferSelect;
