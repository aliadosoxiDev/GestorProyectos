import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// `scripts/con-entorno.ts` indica qué archivo usar; por defecto, desarrollo.
config({ path: process.env.ARCHIVO_ENTORNO ?? ".env.local", quiet: true });

/**
 * Las migraciones usan la conexión DIRECTA (puerto 5432) o el pooler en modo
 * session; el modo transaction no sirve para DDL.
 */
export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  casing: "snake_case",
  dbCredentials: {
    url: process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL!,
  },
  // No tocar los esquemas que administra Supabase (auth, storage...).
  schemaFilter: ["public"],
  strict: true,
  verbose: true,
});
