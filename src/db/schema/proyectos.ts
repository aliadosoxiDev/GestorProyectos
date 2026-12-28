import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { colorProyecto, estadoProyecto, faseProyecto, lineaInversion, modalidad, opcionVinculacion, origenProyecto, tipoIntervencion } from "./enums";

/** Un departamento que cubre el proyecto, con sus municipios y la entidad que recibe allí. */
export type TerritorioProyecto = {
  departamento: string;
  /** Vacío si cubre todo el departamento o aún no se sabe. */
  municipios: string[];
  /** Gobernación, alcaldía, institución educativa... Null solo en ideación. */
  entidad: string | null;
};

export const proyectos = pgTable(
  "proyectos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    /** Cómo se reconoce en tarjetas y listas. Lo propone Hugo y el equipo lo corrige. Null hasta que Hugo lo proponga. */
    nombreCorto: text("nombre_corto"),
    /**
     * Entidad territorial beneficiaria (gobernación, alcaldía...). No es quien
     * presenta: el proyecto lo presenta el contribuyente con Aliados Oxi.
     * Null solo en ideación: se exige al pasar a estructuración.
     */
    entidad: text("entidad"),
    /** Contribuyente que financia y presenta el proyecto, si ya se conoce. */
    contribuyente: text("contribuyente"),
    departamento: text("departamento"),
    /** Municipios que cubre, todos del departamento. Vacío si el proyecto es de todo el departamento o no se eligió. */
    municipios: text("municipios").array().notNull().default([]),
    /**
     * Los demás departamentos, si cubre más de uno. El principal sigue en
     * `departamento`, `municipios` y `entidad`. Para leerlos todos,
     * `territoriosDe` (`features/catalogos/territorios.ts`).
     */
    otrosTerritorios: jsonb("otros_territorios").$type<TerritorioProyecto[]>().notNull().default([]),
    /**
     * Modalidad, opción y fase eligen el catálogo de requisitos (ver `catalogoDe`).
     * Null solo en ideación: la clasificación normativa se define al pasar a
     * estructuración, y sin ella no se evalúa.
     */
    modalidad: modalidad("modalidad"),
    opcion: opcionVinculacion("opcion"),
    /** Fase de presentación: prefactibilidad o factibilidad. */
    fase: faseProyecto("fase"),
    /** Null en proyectos creados antes de pedirla: el evaluador no recibe requisitos sectoriales. */
    lineaInversion: lineaInversion("linea_inversion"),
    /** Null en proyectos creados antes de pedirlo. */
    tipoIntervencion: tipoIntervencion("tipo_intervencion"),
    /**
     * Tipología del Anexo 1 dentro de la línea (ver `features/catalogos/tipologias.ts`).
     * Texto y no enum: el catálogo crece línea por línea. Null si la línea no
     * las distingue o el proyecto se creó antes de pedirla.
     */
    tipologia: text("tipologia"),
    /**
     * Código BPIN del proyecto en el Banco de Proyectos (MGA), si ya lo tiene.
     * Mientras no lo tenga, el nombre es tentativo: la MGA asigna el definitivo.
     */
    bpin: text("bpin"),
    /**
     * ID con que la MGA identifica el proyecto al crearlo, p. ej. 1897046. No es
     * el BPIN, que son 13 o 14 dígitos y llega con el registro en el banco. Es
     * el que llevan los certificados de la entidad.
     */
    idMga: text("id_mga"),
    /** Cuándo se radicó ante la ART. Desde ahí corren los plazos de revisión. */
    radicadoEn: timestamp("radicado_en", { withTimezone: true }),
    /** Null mientras nadie lo elija: se usa uno derivado del id (ver `colorDe`). */
    color: colorProyecto("color"),
    estado: estadoProyecto("estado").notNull().default("expediente"),
    /** Null en proyectos creados antes de pedirlo. */
    origen: origenProyecto("origen"),
    /** Quién formuló el proyecto cuando llega de un tercero, p. ej. la secretaría de planeación. */
    formuladoPor: text("formulado_por"),
    descripcion: text("descripcion"),
    creadoPor: usuario("creado_por"),
    ...timestamps,
  },
  (t) => [index("proyectos_estado_idx").on(t.estado)],
).enableRLS();

export type Proyecto = typeof proyectos.$inferSelect;
export type NuevoProyecto = typeof proyectos.$inferInsert;
