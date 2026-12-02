import { boolean, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { modalidad } from "./enums";

/**
 * Catálogo de requisitos por modalidad (p. ej. la matriz de 32 requisitos).
 * Se carga desde `data/requisitos/*.json` con `pnpm db:seed`.
 */
export const requisitos = pgTable(
  "requisitos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    modalidad: modalidad("modalidad").notNull(),
    codigo: text("codigo").notNull(),
    nombre: text("nombre").notNull(),
    descripcion: text("descripcion").notNull(),
    categoria: text("categoria").notNull(),
    obligatorio: boolean("obligatorio").notNull().default(true),
    /** Entidad que expide el soporte (municipio, UNGRD, ministerio...). */
    responsable: text("responsable"),
    orden: integer("orden").notNull().default(0),
    activo: boolean("activo").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("requisitos_modalidad_codigo_uq").on(t.modalidad, t.codigo)],
).enableRLS();

export type Requisito = typeof requisitos.$inferSelect;
