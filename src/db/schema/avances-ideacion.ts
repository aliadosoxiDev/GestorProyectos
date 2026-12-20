import { jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { ideaciones } from "./ideaciones";

/** La investigación queda en ideaciones. Para los lotes bastan las posiciones. */
export type PosicionesIdea = {
  filas: { versionId: string; indices: number[] }[];
  hallazgos: { versionId: string; desde: number; codigo: string }[];
};

export const avancesIdeacion = pgTable("avances_ideacion", {
  ideacionId: uuid("ideacion_id").notNull().references(() => ideaciones.id, { onDelete: "cascade" }),
  clave: text("clave").notNull(),
  posiciones: jsonb("posiciones").$type<PosicionesIdea>(),
}, (t) => [primaryKey({ columns: [t.ideacionId, t.clave] })]).enableRLS();
