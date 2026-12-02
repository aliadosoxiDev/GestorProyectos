/**
 * Corre en cada archivo de tests contra Postgres, antes de que importe nada:
 * `@/env` valida las variables y `@/db` abre el pool al importarse.
 */
import { beforeEach, inject } from "vitest";

process.env.DATABASE_URL = inject("databaseUrl");
// Valores de relleno: `@/env` los exige, pero estos tests no llaman a Supabase ni a la IA.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://127.0.0.1:56321";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= "test-relleno";
process.env.SUPABASE_SECRET_KEY ??= "test-relleno";
process.env.IA_PROVEEDOR = "anthropic";
process.env.ANTHROPIC_API_KEY ??= "test-relleno";

const { db } = await import("@/db");
const { sql } = await import("drizzle-orm");

// Cada test parte de una base vacía, usuarios de `auth` incluidos. Las
// migraciones viven en el esquema `drizzle`, así que no se tocan.
beforeEach(async () => {
  const tablas = await db.execute<{ schemaname: string; tablename: string }>(
    sql`select schemaname, tablename from pg_tables where schemaname in ('public', 'auth')`,
  );
  if (tablas.length === 0) return;
  const lista = tablas.map((t) => `"${t.schemaname}"."${t.tablename}"`).join(", ");
  await db.execute(sql.raw(`truncate ${lista} restart identity cascade`));
});
