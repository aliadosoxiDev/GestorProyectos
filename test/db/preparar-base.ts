/**
 * Prepara la base de los tests contra Postgres (`*.db.test.ts`, `pnpm test:db`).
 *
 * Nunca usa una base existente: crea una nueva y vacía en el servidor de
 * `TEST_DATABASE_URL`, le aplica las migraciones de `drizzle/` (las mismas que
 * producción, así que cada corrida prueba también que el esquema migra desde
 * cero) y la borra al terminar. La base de desarrollo que vive en ese mismo
 * servidor no se toca.
 *
 * Solo acepta un servidor local: la base se crea y se borra, y apuntar esto a un
 * servidor remoto por un `.env` equivocado no puede ser una posibilidad.
 */
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

/** El Postgres de `pnpm supabase:start`. */
const SERVIDOR_POR_DEFECTO = "postgresql://postgres:postgres@127.0.0.1:56322/postgres";
const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function preparar(project: TestProject) {
  const servidor = new URL(process.env.TEST_DATABASE_URL ?? SERVIDOR_POR_DEFECTO);
  if (!HOSTS_LOCALES.has(servidor.hostname)) {
    throw new Error(`TEST_DATABASE_URL tiene que ser un servidor local y apunta a ${servidor.hostname}.`);
  }

  const nombre = `gestor_test_${process.pid}_${Date.now()}`;
  const admin = postgres(servidor.toString(), { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`create database "${nombre}"`);
  } catch (error) {
    await admin.end();
    throw new Error(
      `No se pudo crear la base de tests en ${servidor.host}. ¿Está levantado Postgres? ` +
        `(pnpm supabase:start, o TEST_DATABASE_URL)\n${String(error)}`,
    );
  }

  const url = new URL(servidor);
  url.pathname = `/${nombre}`;
  const cliente = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    // Las columnas de usuario apuntan a `auth.users`, que en Supabase crea Auth
    // y no las migraciones. Una base nueva no lo tiene, ni siquiera en el
    // servidor de Supabase local: basta la tabla con su id.
    await cliente.unsafe(`
      create schema if not exists auth;
      create table if not exists auth.users (id uuid primary key);
    `);
    await migrate(drizzle(cliente), { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  } finally {
    await cliente.end();
  }

  project.provide("databaseUrl", url.toString());

  return async () => {
    await admin.unsafe(`drop database if exists "${nombre}" with (force)`);
    await admin.end();
  };
}
