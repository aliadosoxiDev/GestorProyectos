import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { estadoProyecto, lineaInversion, modalidad, tipoIntervencion } from "./enums";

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
    /** Null en proyectos creados antes de pedirla: el evaluador no recibe requisitos sectoriales. */
    lineaInversion: lineaInversion("linea_inversion"),
    /** Null en proyectos creados antes de pedirlo. */
    tipoIntervencion: tipoIntervencion("tipo_intervencion"),
    /** Código BPIN del proyecto en el Banco de Proyectos (MGA), si ya lo tiene. */
    bpin: text("bpin"),
    estado: estadoProyecto("estado").notNull().default("borrador"),
    descripcion: text("descripcion"),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [index("proyectos_estado_idx").on(t.estado)],
).enableRLS();

export type Proyecto = typeof proyectos.$inferSelect;
export type NuevoProyecto = typeof proyectos.$inferInsert;
