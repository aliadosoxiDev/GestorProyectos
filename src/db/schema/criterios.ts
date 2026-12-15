import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { estadoPropuestaCriterios, lineaInversion } from "./enums";

/**
 * Lo que Hugo aprendió de proyectos aprobados de una línea de inversión y de
 * las observaciones de los ministerios, ya revisado por el equipo: requisitos
 * que la lista de chequeo no pide (como la disposición de residuos en obra),
 * cómo se arma el presupuesto, el cronograma típico, los errores frecuentes y
 * cómo evalúan los ministerios. Los agentes de cada etapa lo reciben siempre
 * para los proyectos de esa línea. Ver docs/producto/criterios.md.
 */
export const criteriosLinea = pgTable("criterios_linea", {
  linea: lineaInversion("linea").primaryKey(),
  /** Markdown con las secciones de `SECCIONES_CRITERIOS`. */
  contenido: text("contenido").notNull(),
  /** Ids en la biblioteca de los proyectos de donde salió. */
  fuentes: text("fuentes").array().notNull().default(sql`'{}'::text[]`),
  /** Sube con cada aprobación o edición: una propuesta hecha sobre otra revisión ya no se puede aprobar. */
  revision: integer("revision").notNull().default(1),
  actualizadoPor: usuario("actualizado_por"),
  ...timestamps,
}).enableRLS();

/**
 * Un cambio a los criterios de una línea que Hugo propone después de leer un
 * proyecto de ejemplo. Nada llega a los agentes hasta que alguien lo aprueba.
 * Si ya había una pendiente de la misma línea, la nueva parte de ella y la
 * reemplaza: siempre hay a lo sumo una pendiente o en curso por línea.
 */
export const propuestasCriterios = pgTable(
  "propuestas_criterios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    linea: lineaInversion("linea").notNull(),
    /** Id en la biblioteca del proyecto que Hugo leyó. */
    documento: text("documento").notNull(),
    tituloDocumento: text("titulo_documento").notNull(),
    estado: estadoPropuestaCriterios("estado").notNull().default("en_curso"),
    /** Los criterios completos como quedarían. Null mientras Hugo lee. */
    contenido: text("contenido"),
    /** Qué cambió frente a la versión vigente, en pocas líneas. */
    resumen: text("resumen"),
    /** Las fuentes de los criterios propuestos: las vigentes, las de la propuesta que reemplaza y este documento. */
    fuentes: text("fuentes").array().notNull().default(sql`'{}'::text[]`),
    /** Revisión de `criterios_linea` sobre la que se hizo (0: la línea no tenía criterios). */
    revisionBase: integer("revision_base"),
    error: text("error"),
    solicitadoPor: usuario("solicitado_por"),
    revisadoPor: usuario("revisado_por"),
    ...timestamps,
  },
  (t) => [
    index("propuestas_criterios_linea_idx").on(t.linea, t.createdAt),
    uniqueIndex("propuestas_criterios_una_en_curso_uq").on(t.linea).where(sql`${t.estado} = 'en_curso'`),
  ],
).enableRLS();

export type CriteriosLinea = typeof criteriosLinea.$inferSelect;
export type PropuestaCriterios = typeof propuestasCriterios.$inferSelect;
