import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { colorProyecto, estadoProyecto, faseProyecto, lineaInversion, modalidad, opcionVinculacion, tipoIntervencion } from "./enums";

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
    /** Con modalidad y fase elige el catálogo de requisitos. Los proyectos anteriores quedaron en Fiducia. */
    opcion: opcionVinculacion("opcion").notNull().default("fiducia"),
    /** Los proyectos anteriores quedaron en factibilidad, la única fase que se evaluaba. */
    fase: faseProyecto("fase").notNull().default("factibilidad"),
    /** Null en proyectos creados antes de pedirla: el evaluador no recibe requisitos sectoriales. */
    lineaInversion: lineaInversion("linea_inversion"),
    /** Null en proyectos creados antes de pedirlo. */
    tipoIntervencion: tipoIntervencion("tipo_intervencion"),
    /** Código BPIN del proyecto en el Banco de Proyectos (MGA), si ya lo tiene. */
    bpin: text("bpin"),
    /** Null mientras nadie lo elija: se usa uno derivado del id (ver `colorDe`). */
    color: colorProyecto("color"),
    estado: estadoProyecto("estado").notNull().default("borrador"),
    descripcion: text("descripcion"),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [index("proyectos_estado_idx").on(t.estado)],
).enableRLS();

export type Proyecto = typeof proyectos.$inferSelect;
export type NuevoProyecto = typeof proyectos.$inferInsert;
