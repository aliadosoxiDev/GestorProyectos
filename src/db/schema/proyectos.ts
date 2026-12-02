import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { estadoProyecto, modalidad } from "./enums";

export const proyectos = pgTable(
  "proyectos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    /** Entidad territorial que presenta el proyecto (gobernación, municipio...). */
    entidad: text("entidad").notNull(),
    departamento: text("departamento"),
    municipio: text("municipio"),
    modalidad: modalidad("modalidad").notNull().default("oxi_reconstruccion"),
    estado: estadoProyecto("estado").notNull().default("borrador"),
    descripcion: text("descripcion"),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [index("proyectos_estado_idx").on(t.estado)],
).enableRLS();

export type Proyecto = typeof proyectos.$inferSelect;
export type NuevoProyecto = typeof proyectos.$inferInsert;
