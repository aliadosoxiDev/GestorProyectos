/**
 * Bases de Postgres que se crean vacías, se migran desde cero y se borran. Las
 * usan los tests (`preparar-base.ts`) y la prueba del conector con un modelo
 * (`scripts/mcp-prueba`).
 *
 * Solo acepta un servidor local: la base se crea y se borra, y apuntar esto a un
 * servidor remoto por un `.env` equivocado no puede ser una posibilidad.
 */
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** El Postgres de `pnpm supabase:start`. */
const SERVIDOR_POR_DEFECTO = "postgresql://postgres:postgres@127.0.0.1:56322/postgres";
const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

function servidorLocal() {
  const servidor = new URL(process.env.TEST_DATABASE_URL ?? SERVIDOR_POR_DEFECTO);
  if (!HOSTS_LOCALES.has(servidor.hostname)) {
    throw new Error(`TEST_DATABASE_URL tiene que ser un servidor local y apunta a ${servidor.hostname}.`);
  }
  return servidor;
}

const urlDe = (servidor: URL, nombre: string) => {
  const url = new URL(servidor);
  url.pathname = `/${nombre}`;
  return url.toString();
};

/** Corre algo en la base de administración del servidor y cierra la conexión. */
async function comoAdmin<T>(servidor: URL, hacer: (admin: postgres.Sql) => Promise<T>): Promise<T> {
  const admin = postgres(servidor.toString(), { max: 1, onnotice: () => {} });
  try {
    return await hacer(admin);
  } finally {
    await admin.end();
  }
}

/** Crea una base vacía con las migraciones de `drizzle/`. */
export async function crearBaseMigrada(nombre: string): Promise<string> {
  const servidor = servidorLocal();
  try {
    await comoAdmin(servidor, (admin) => admin.unsafe(`create database "${nombre}"`));
  } catch (error) {
    throw new Error(
      `No se pudo crear la base de tests en ${servidor.host}. ¿Está levantado Postgres? ` +
        `(pnpm supabase:start, o TEST_DATABASE_URL)\n${String(error)}`,
    );
  }
  const url = urlDe(servidor, nombre);
  const cliente = postgres(url, { max: 1, onnotice: () => {} });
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
  return url;
}

export const borrarBase = (nombre: string) =>
  comoAdmin(servidorLocal(), (admin) => admin.unsafe(`drop database if exists "${nombre}" with (force)`));
