import { integer, pgTable, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";
import { timestamps } from "./columnas";

/**
 * Hasta qué publicación de `features/novedades/novedades.ts` vio cada persona.
 * El texto de las novedades vive en el código y sale con cada deploy: aquí solo
 * se sabe a quién mostrarle qué al entrar. Ver docs/producto/novedades.md.
 */
export const novedadesVistas = pgTable("novedades_vistas", {
  usuarioId: uuid("usuario_id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  /** `numero` de la publicación más reciente que cerró. */
  ultima: integer("ultima").notNull(),
  ...timestamps,
}).enableRLS();
