import { sql } from "drizzle-orm";
import { check, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";
import { rolAcceso } from "./enums";

/**
 * Roles especiales por correo, administrados a mano desde el Table Editor de
 * Supabase. El acceso a la app lo controlan las invitaciones de Supabase Auth;
 * esta tabla (`rol = "admin"`) y `ADMIN_EMAILS` definen quién edita el
 * catálogo de requisitos y la biblioteca (ver `docs/operaciones/accesos.md`).
 */
export const accesos = pgTable(
  "accesos",
  {
    /** En minúsculas y sin espacios: así se compara con el correo de la sesión. */
    correo: text("correo").primaryKey(),
    rol: rolAcceso("rol").notNull().default("miembro"),
    /** Quién es o por qué tiene acceso. Solo para quien administra la tabla. */
    nota: text("nota"),
    ...timestamps,
  },
  (t) => [check("accesos_correo_normalizado", sql`${t.correo} = lower(btrim(${t.correo})) and ${t.correo} like '%_@_%'`)],
).enableRLS();
