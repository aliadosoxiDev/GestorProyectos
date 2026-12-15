import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { proyectos } from "./proyectos";

export const memoriaProyecto = pgTable("memoria_proyecto", {
  proyectoId: uuid("proyecto_id").primaryKey().references(() => proyectos.id, { onDelete: "cascade" }),
  instrucciones: text("instrucciones").notNull().default(""),
  resumen: text("resumen").notNull().default(""),
  revision: integer("revision").notNull().default(1),
}).enableRLS();
