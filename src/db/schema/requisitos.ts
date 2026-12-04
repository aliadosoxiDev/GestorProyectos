import { boolean, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { documentoRequisito, faseProyecto, modalidad, opcionVinculacion } from "./enums";

/**
 * Catálogo de requisitos por modalidad, opción de vinculación y fase (listas
 * de verificación de la ART). Se carga desde `data/requisitos/*.json` con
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
    /** Entidad que expide el soporte (municipio, UNGRD, ministerio...). */
    responsable: text("responsable"),
    orden: integer("orden").notNull().default(0),
    activo: boolean("activo").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("requisitos_catalogo_codigo_uq").on(t.modalidad, t.opcion, t.fase, t.codigo)],
).enableRLS();

export type Requisito = typeof requisitos.$inferSelect;
