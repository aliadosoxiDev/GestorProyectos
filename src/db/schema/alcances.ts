import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { estadoCambioAlcance, origenCambioAlcance } from "./enums";
import { proyectos } from "./proyectos";

/** Lo que recibe una sede o activo de un componente del proyecto. */
export type ComponenteActivo = {
  /** P. ej. "Computador portátil" o "Conectividad". */
  nombre: string;
  /** Null si lo recibe y todavía no se sabe cuánto. */
  cantidad: number | null;
  /** El equipo aún no lo da por cierto. */
  porConfirmar?: true;
};

/** Una sede, predio o activo que cubre el proyecto. */
export type ActivoAlcance = {
  /** El código que lo identifica: el DANE de la sede en educación. */
  codigo: string;
  nombre: string;
  municipio: string;
  /** La institución u otra agrupación a la que pertenece. */
  grupo: string | null;
  componentes: ComponenteActivo[];
  /** Si se puede ocupar, según la última matriz (habitable, uso restringido...). */
  concepto: string | null;
  /** En qué va la ficha que prueba el daño. */
  soporte: string | null;
};

type ReferenciaActivo = Pick<ActivoAlcance, "codigo" | "nombre" | "municipio">;

/** La diferencia entre el alcance de antes y el propuesto. La calcula el código. */
export type DiferenciaAlcance = {
  entran: ActivoAlcance[];
  salen: ReferenciaActivo[];
  cambian: (ReferenciaActivo & { campos: { campo: string; antes: string | null; despues: string | null }[]; queda: ActivoAlcance })[];
  /** Los municipios de la ficha, si también cambian. */
  municipios: { antes: string[]; despues: string[] } | null;
};

/** Lo que se hace con el alcance y queda atrás cuando cambia. */
export type PiezaDelAlcance = "idea" | "presupuesto" | "evaluacion" | "mga" | "formatos" | "documento";

/** Quién revisó una pieza que se hizo con el alcance anterior, y cuándo (fecha ISO). */
export type AlDiaAlcance = Partial<Record<PiezaDelAlcance, { en: string; por: string }>>;

/** Qué cubre hoy el proyecto, según lo último que confirmó el equipo. Sin fila, nadie lo ha definido. */
export const alcances = pgTable("alcances", {
  proyectoId: uuid("proyecto_id").primaryKey().references(() => proyectos.id, { onDelete: "cascade" }),
  activos: jsonb("activos").$type<ActivoAlcance[]>().notNull(),
  /** Sube con cada cambio confirmado: así se sabe si una propuesta se hizo sobre otro alcance. */
  revision: integer("revision").notNull(),
  /** Lo que alguien dio por revisado después de un cambio, aunque no se haya rehecho. */
  alDia: jsonb("al_dia").$type<AlDiaAlcance>().notNull().default({}),
  ...timestamps,
}).enableRLS();

/**
 * Los cambios propuestos al alcance y, una vez confirmados, el registro de lo
 * que decidió el equipo. No se borran: una decisión nueva va en otra fila.
 */
export const cambiosAlcance = pgTable(
  "cambios_alcance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id").notNull().references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoCambioAlcance("estado").notNull().default("pendiente"),
    origen: origenCambioAlcance("origen").notNull(),
    /** Qué cambia y por qué, en palabras del equipo. */
    motivo: text("motivo").notNull(),
    /** De dónde sale: un documento, un correo o quien lo decidió. */
    fuente: text("fuente").notNull(),
    diferencia: jsonb("diferencia").$type<DiferenciaAlcance>().notNull(),
    /** Lo que no cuadró al leer el libro. */
    avisos: jsonb("avisos").$type<string[]>().notNull().default([]),
    /** La revisión del alcance sobre la que se calculó. 0 si no había. */
    revisionBase: integer("revision_base").notNull(),
    /** Quien lo pidió desde Claude. Null si lo propuso Hugo en un chat del equipo. */
    propuestoPor: usuario("propuesto_por"),
    resueltoPor: usuario("resuelto_por"),
    /** El nombre queda escrito: el registro debe decir quién decidió aunque la cuenta se borre. */
    resueltoPorNombre: text("resuelto_por_nombre"),
    resueltoEn: timestamp("resuelto_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("cambios_alcance_proyecto_idx").on(t.proyectoId, t.createdAt)],
).enableRLS();

export type Alcance = typeof alcances.$inferSelect;
export type CambioAlcance = typeof cambiosAlcance.$inferSelect;
