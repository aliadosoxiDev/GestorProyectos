import { timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/** Columnas reutilizables. No define tablas, solo ayudantes. */

export const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Referencia a un usuario de Supabase Auth; si se borra el usuario queda en null. */
export const usuario = (nombre: string) => uuid(nombre).references(() => authUsers.id, { onDelete: "set null" });
