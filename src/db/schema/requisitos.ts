import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentoRequisito, etapaRequisito, faseProyecto, modalidad, opcionVinculacion, verificacionRequisito } from "./enums";

/**
 * Una pregunta concreta en que se parte un requisito, tomada de la norma que
 * lo exige. El evaluador responde cada una (sí, no, no aplica) y el veredicto
 * del requisito sale de las respuestas (ver `features/evaluaciones/domain/comprobaciones.ts`).
 */
export type ComprobacionRequisito = {
  /** Código del requisito y número, p. ej. "OXIR-14.3". */
  id: string;
  pregunta: string;
  /** Dónde lo exige la norma, p. ej. "Anexo 1, educación pública, TIC, pág. 65". */
  fuente: string;
  /** Cuándo aplica, si no siempre. Solo con condición se admite "no aplica". */
  condicion: string | null;
  /** Tipologías del proyecto a las que aplica (ver `features/catalogos/tipologias.ts`). Vacío: a todas. */
  tipologias: string[];
};

/**
 * Catálogo de requisitos por modalidad, opción de vinculación y fase (listas
 * de verificación de la ART). Se carga desde `contenido/requisitos/*.json` con
 * `pnpm db:seed`.
 */
export const requisitos = pgTable(
  "requisitos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    modalidad: modalidad("modalidad").notNull(),
    /** Los valores por defecto son los del catálogo que existía antes de separar por opción y fase. */
    opcion: opcionVinculacion("opcion").notNull().default("fiducia"),
    fase: faseProyecto("fase").notNull().default("factibilidad"),
    codigo: text("codigo").notNull(),
    nombre: text("nombre").notNull(),
    descripcion: text("descripcion").notNull(),
    categoria: text("categoria").notNull(),
    /** Entregable en que se verifica. La pantalla del catálogo agrupa por él. */
    documento: documentoRequisito("documento").notNull(),
    obligatorio: boolean("obligatorio").notNull().default(true),
    /**
     * Etapa desde la que se exige en un proyecto propio. Antes, lo que falta
     * queda pendiente y no incumplido. En un proyecto externo se exige todo
     * desde el principio.
     */
    exigibleDesde: etapaRequisito("exigible_desde").notNull().default("estructuracion"),
    /** Cómo se verifica: en el expediente, con lo que produce el gestor o con el soporte de un tercero. */
    verificaCon: verificacionRequisito("verifica_con").notNull().default("expediente"),
    /**
     * Si admite una excepción interna justificada al declarar el proyecto
     * listo. Lo obligatorio por la norma no la admite: por defecto, no.
     */
    exceptuable: boolean("exceptuable").notNull().default(false),
    /** Entidad que expide el soporte (municipio, UNGRD, ministerio...). */
    responsable: text("responsable"),
    orden: integer("orden").notNull().default(0),
    /**
     * Preguntas en que se parte el requisito. Vacío: el evaluador da el
     * veredicto de conjunto, como antes de tenerlas.
     */
    comprobaciones: jsonb("comprobaciones").$type<ComprobacionRequisito[]>().notNull().default(sql`'[]'::jsonb`),
    activo: boolean("activo").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("requisitos_catalogo_codigo_uq").on(t.modalidad, t.opcion, t.fase, t.codigo)],
).enableRLS();

export type Requisito = typeof requisitos.$inferSelect;
