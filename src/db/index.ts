import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/env";
import * as schema from "./schema";

/**
 * Cliente único de Postgres. En desarrollo se reutiliza entre recargas (HMR)
 * para no agotar las conexiones del pooler.
 *
 * `prepare: false` es obligatorio con el pooler de Supabase en modo
 * transaction (puerto 6543), que no soporta prepared statements.
 */
const globalForDb = globalThis as unknown as { pg?: postgres.Sql };

const client =
  globalForDb.pg ??
  postgres(env.DATABASE_URL, {
    prepare: false,
    max: env.NODE_ENV === "production" ? 5 : 3,
  });

if (env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client, { schema, casing: "snake_case" });
export type Db = typeof db;
