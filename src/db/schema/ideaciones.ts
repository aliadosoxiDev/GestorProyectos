import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import {
  estadoIdeacion,
  type FaseProyecto,
  type LineaInversion,
  type Modalidad,
  type TipoIntervencion,
} from "./enums";
import { proyectos } from "./proyectos";

/** De dónde sale un dato de la idea: una página web, un documento del expediente o la biblioteca. */
export type FuenteIdea = {
  titulo: string;
  /** Null si no viene de internet. */
  url: string | null;
  /** Nombre exacto del documento del expediente o de la biblioteca, si sale de ahí. */
  documento: string | null;
  /** Qué dato aporta a la idea. */
  aporta: string;
};

/** Clasificación normativa que Hugo propone. Cada campo es null si no hay base para elegirlo. */
export type ClasificacionSugerida = {
  modalidad: Modalidad | null;
  lineaInversion: LineaInversion | null;
  tipoIntervencion: TipoIntervencion | null;
  /** Id de `TIPOLOGIAS` (ver `features/proyectos/tipologias.ts`). */
  tipologia: string | null;
  fase: FaseProyecto | null;
  justificacion: string;
};

/** Un soporte que habrá que conseguir para el expediente. */
export type SoporteIdea = { documento: string; expide: string; motivo: string };

/** Perfil de la idea de proyecto, con la estructura de la identificación en la MGA. */
export type PerfilIdea = {
  nombre: string;
  resumen: string;
  problema: string;
  causas: string[];
  efectos: string[];
  poblacion: { descripcion: string; cantidad: number | null; fuente: string | null };
  objetivoGeneral: string;
  objetivosEspecificos: string[];
  alternativa: { descripcion: string; productos: string[] };
  localizacion: string;
  /** En Obras por Impuestos para la Reconstrucción, cómo se relaciona con la emergencia. */
  vinculoEmergencia: string | null;
  alineacion: { instrumento: string; como: string }[];
  costoEstimado: { rango: string; base: string } | null;
  clasificacion: ClasificacionSugerida;
  soportes: SoporteIdea[];
  /** Datos que Hugo no pudo confirmar y que el equipo debe conseguir. */
  vacios: string[];
  fuentes: FuenteIdea[];
};

export type SeveridadObservacion = "alta" | "media" | "baja";

/** Una observación del agente validador sobre la idea. */
export type ObservacionIdea = {
  aspecto: string;
  severidad: SeveridadObservacion;
  detalle: string;
  sugerencia: string;
};

/** Lo que dijo el validador en su última revisión. Pasa si no hay observaciones de severidad alta. */
export type ValidacionIdea = {
  pasa: boolean;
  resumen: string;
  observaciones: ObservacionIdea[];
};

/**
 * Una corrida del agente de ideación sobre un proyecto en ideación: investiga
 * en internet y en lo que se haya subido, propone el perfil de la idea y el
 * validador lo revisa antes de que una persona lo apruebe.
 */
export const ideaciones = pgTable(
  "ideaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoIdeacion("estado").notNull().default("pendiente"),
    /** Ideación anterior que se ajusta con las indicaciones. Null en la primera. */
    basadaEn: uuid("basada_en").references((): AnyPgColumn => ideaciones.id, { onDelete: "set null" }),
    /** Qué pidió la persona al lanzar la ideación o al pedir ajustes. */
    indicaciones: text("indicaciones"),
    modelo: text("modelo"),
    /** Informe de la búsqueda en internet. Null si no se buscó (worker local). */
    investigacion: text("investigacion"),
    perfil: jsonb("perfil").$type<PerfilIdea>(),
    validacion: jsonb("validacion").$type<ValidacionIdea>(),
    /** Veces que el ideador propuso la idea: la primera y las que el validador devolvió. */
    rondas: integer("rondas").notNull().default(0),
    error: text("error"),
    /** Documentos del expediente que no cupieron en la llamada y el agente no leyó. */
    documentosOmitidos: jsonb("documentos_omitidos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    // Consumo, para calcular el costo por proyecto.
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),
    /** Búsquedas en internet que hizo el agente: se cobran aparte de los tokens. */
    busquedasWeb: integer("busquedas_web").notNull().default(0),

    // Revisión humana.
    iniciadaPor: usuario("iniciada_por"),
    revisadaPor: usuario("revisada_por"),
    revisadaEn: timestamp("revisada_en", { withTimezone: true }),
    comentarioRevision: text("comentario_revision"),

    finalizadaEn: timestamp("finalizada_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("ideaciones_proyecto_idx").on(t.proyectoId, t.createdAt)],
).enableRLS();

export type Ideacion = typeof ideaciones.$inferSelect;
