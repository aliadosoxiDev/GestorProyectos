import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { proyectos } from "./proyectos";

export const memoriaProyecto = pgTable("memoria_proyecto", {
  proyectoId: uuid("proyecto_id").primaryKey().references(() => proyectos.id, { onDelete: "cascade" }),
  instrucciones: text("instrucciones").notNull().default(""),
  resumen: text("resumen").notNull().default(""),
  revision: integer("revision").notNull().default(1),
  /** Cuándo falló por última vez sumar un turno. El equipo lo descarta al guardar desde el panel. */
  falloEn: timestamp("fallo_en", { withTimezone: true }),
}).enableRLS();
