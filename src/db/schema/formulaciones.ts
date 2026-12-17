import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { ESTADOS_FORMULACION_EN_PROCESO, estadoFormulacion } from "./enums";
import type { SeveridadObservacion } from "./ideaciones";
import { proyectos } from "./proyectos";

/**
 * Un bloque del cuerpo del documento técnico. El agente entrega datos, no
 * LaTeX: la app los convierte con `escaparLatex` (ver
 * `features/formulacion/documento-latex.ts`), así el modelo no puede romper la
 * compilación ni meter comandos de TeX.
 */
export type BloqueDocumento =
  | { tipo: "parrafo"; texto: string }
  | { tipo: "lista"; items: string[] }
  | { tipo: "tabla"; titulo: string; columnas: string[]; filas: string[][]; fuente: string }
  /** Dónde va el árbol de problemas u objetivos del documento. */
  | { tipo: "arbol"; cual: "problemas" | "objetivos" };

/** Un apartado dentro de un capítulo: 2 es x.y, 3 es x.y.z y 4 es x.y.z.w. */
export type ApartadoDocumento = { nivel: 2 | 3 | 4; titulo: string; bloques: BloqueDocumento[] };

/** Un capítulo de la plantilla del documento técnico. `id` es de `CAPITULOS` en `features/formulacion/domain/capitulos.ts`. */
export type CapituloDocumento = { id: string; bloques: BloqueDocumento[]; apartados: ApartadoDocumento[] };

/** Una rama del árbol: el efecto o la causa directa y sus indirectos. */
export type RamaArbol = { texto: string; hijos: string[] };

/**
 * Árbol de problemas o de objetivos. Los efectos van arriba y las causas abajo.
 * En el de objetivos, `efectos` son los fines y `causas` los medios.
 */
export type ArbolDocumento = { centro: string; efectos: RamaArbol[]; causas: RamaArbol[] };

/** El documento técnico como lo redactó el agente formulador. */
export type DocumentoTecnico = {
  /** Para el encabezado de las páginas. */
  nombreCorto: string;
  duracionMeses: number | null;
  capitulos: CapituloDocumento[];
  arbolProblemas: ArbolDocumento | null;
  arbolObjetivos: ArbolDocumento | null;
  /** Datos que el formulador no encontró con fuente y que el equipo debe conseguir. */
  vacios: string[];
};

/** Una observación del validador sobre un capítulo del documento. */
export type ObservacionFormulacion = {
  /** Id del capítulo, o `general` si toca a todo el documento. */
  capitulo: string;
  severidad: SeveridadObservacion;
  detalle: string;
  sugerencia: string;
};

/** Lo que dijo el validador en su última revisión. Pasa si no hay observaciones de severidad alta. */
export type ValidacionFormulacion = {
  /** Sin marca corresponde a la redacción original, antes de las ediciones del hilo. */
  edicion?: number;
  /** Del contenido validado, para reutilizar el dictamen si deshacer devuelve el documento a ese contenido. */
  huella?: string;
  pasa: boolean;
  resumen: string;
  observaciones: ObservacionFormulacion[];
};

/**
 * Una corrida del agente formulador sobre un proyecto en formulación: redacta
 * el documento técnico con la plantilla de la MGA, el validador lo revisa, se
 * compila el PDF con el servicio LaTeX y una persona lo aprueba.
 */
export const formulaciones = pgTable(
  "formulaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoFormulacion("estado").notNull().default("pendiente"),
    /** Formulación anterior que se ajusta con las indicaciones. Null en la primera. */
    basadaEn: uuid("basada_en").references((): AnyPgColumn => formulaciones.id, { onDelete: "set null" }),
    /** Qué pidió la persona al lanzar la formulación o al pedir ajustes. */
    indicaciones: text("indicaciones"),
    modelo: text("modelo"),
    documento: jsonb("documento").$type<DocumentoTecnico>(),
    validacion: jsonb("validacion").$type<ValidacionFormulacion>(),
    /** Veces que el formulador redactó: la primera y las que el validador devolvió. */
    rondas: integer("rondas").notNull().default(0),
    /** PDF compilado en el bucket de documentos. */
    pdfPath: text("pdf_path"),
    /** Veces que el documento cambió en su sitio desde el hilo (un cambio de Hugo o deshacerlo). */
    edicionesDocumento: integer("ediciones_documento").notNull().default(0),
    /** De qué edición es el PDF. Si es menor que `edicionesDocumento`, el PDF no refleja el documento. */
    pdfDeEdicion: integer("pdf_de_edicion").notNull().default(0),
    /** Por qué no se pudo volver a armar el PDF después de un cambio en su sitio. */
    errorPdf: text("error_pdf"),
    error: text("error"),
    /** Documentos del expediente que no cupieron en la llamada y el agente no leyó. */
    documentosOmitidos: jsonb("documentos_omitidos").$type<string[]>().notNull().default(sql`'[]'::jsonb`),

    // Consumo, para calcular el costo por proyecto.
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    tokensCacheLectura: integer("tokens_cache_lectura").notNull().default(0),
    tokensCacheEscritura: integer("tokens_cache_escritura").notNull().default(0),

    // Revisión humana.
    iniciadaPor: usuario("iniciada_por"),
    revisadaPor: usuario("revisada_por"),
    revisadaEn: timestamp("revisada_en", { withTimezone: true }),
    comentarioRevision: text("comentario_revision"),

    finalizadaEn: timestamp("finalizada_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("formulaciones_proyecto_idx").on(t.proyectoId, t.createdAt),
    // Dos formulaciones del mismo proyecto a la vez pisarían el documento y pagarían doble.
    // Revisarlo antes de insertar no alcanza con dos clics seguidos: lo asegura la base.
    uniqueIndex("formulaciones_una_en_proceso_uq")
      .on(t.proyectoId)
      .where(sql.raw(`estado in (${ESTADOS_FORMULACION_EN_PROCESO.map((e) => `'${e}'`).join(", ")})`)),
  ],
).enableRLS();

export type Formulacion = typeof formulaciones.$inferSelect;
