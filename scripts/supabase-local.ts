/**
 * Administra el Supabase local (supabase/config.toml, CLI en Docker).
 *
 *   tsx scripts/supabase-local.ts setup      migraciones de Drizzle + seed
 *   tsx scripts/supabase-local.ts sync-env   escribe las variables locales en .env.local
 *
 * `setup` fija la URL de la base local aquí adentro y no lee ningún archivo de
 * entorno, así que no puede terminar migrando otra base por un .env mal puesto.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";
import postgres from "postgres";

const LOCAL_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:56322/postgres";
const LOCAL_API_URL = "http://127.0.0.1:56321";
const raiz = path.resolve(import.meta.dirname, "..");
const entornoApp = path.join(raiz, ".env.local");

function esLocal(valor: string | undefined) {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(valor ?? "").hostname);
  } catch {
    return false;
  }
}

/** Llaves de `supabase status`. Las imprime la CLI y son iguales en toda instalación local. */
function llavesLocales() {
  const r = spawnSync("supabase", ["status", "-o", "env"], { cwd: raiz, encoding: "utf8" });
  if (r.error) throw new Error("No se encontró la CLI de Supabase (brew install supabase/tap/supabase).");
  const valores = parse(r.stdout ?? "");
  if (r.status !== 0 || !valores.PUBLISHABLE_KEY || !valores.SECRET_KEY) {
    throw new Error("Supabase local no está corriendo. Levántalo con `pnpm supabase:start`.");
  }
  return { publishable: valores.PUBLISHABLE_KEY, secret: valores.SECRET_KEY };
}

function ejecutar(comando: string[], env: NodeJS.ProcessEnv) {
  const r = spawnSync(comando[0], comando.slice(1), { cwd: raiz, env, stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}

async function setup() {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await sql`select 1`;
  } catch (error) {
    await sql.end();
    throw new Error(
      `No hay un Supabase local en 127.0.0.1:56322 (${(error as Error).message}). Levántalo con \`pnpm supabase:start\`.`,
    );
  }

  const { secret } = llavesLocales();
  // ARCHIVO_ENTORNO apunta a un archivo que no existe para que drizzle.config.ts
  // y el seed no completen nada con .env.local.
  const env = {
    ...process.env,
    ARCHIVO_ENTORNO: "supabase/.sin-archivo",
    DB_ENVIRONMENT: "development",
    DATABASE_URL: LOCAL_DATABASE_URL,
    DATABASE_URL_DIRECT: LOCAL_DATABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: LOCAL_API_URL,
    SUPABASE_SECRET_KEY: secret,
    SUPABASE_STORAGE_BUCKET: "documentos",
  };

  console.log("1/2 Migraciones de Drizzle contra el Supabase local…");
  ejecutar(["pnpm", "exec", "drizzle-kit", "migrate"], env);
  console.log("2/2 Seed (catálogo de requisitos)…");
  ejecutar(["pnpm", "exec", "tsx", "scripts/seed.ts"], env);

  const [{ tablas }] = await sql<{ tablas: number }[]>`
    select count(*)::int as tablas from information_schema.tables where table_schema = 'public'`;
  await sql.end();
  console.log(`Listo: ${tablas} tablas en public.`);
}

/** Escribe en .env.local las variables del Supabase local, sin tocar las demás. */
function syncEnv() {
  let contenido = existsSync(entornoApp) ? readFileSync(entornoApp, "utf8") : "";
  const actuales = parse(contenido);
  if (actuales.DATABASE_URL && !esLocal(actuales.DATABASE_URL)) {
    throw new Error(
      "`.env.local` apunta a una base remota. Muévela a otro archivo o borra DATABASE_URL antes de cambiar a la local.",
    );
  }

  const { publishable, secret } = llavesLocales();
  const cambios: Record<string, string> = {
    DB_ENVIRONMENT: "development",
    DATABASE_URL: LOCAL_DATABASE_URL,
    DATABASE_URL_DIRECT: LOCAL_DATABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: LOCAL_API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
    SUPABASE_SECRET_KEY: secret,
    SUPABASE_STORAGE_BUCKET: "documentos",
  };
  for (const [clave, valor] of Object.entries(cambios)) {
    const patron = new RegExp(`^${clave}=.*$`, "m");
    contenido = patron.test(contenido)
      ? contenido.replace(patron, `${clave}=${valor}`)
      : `${contenido.trimEnd()}\n${clave}=${valor}\n`.trimStart();
  }
  writeFileSync(entornoApp, contenido, { mode: 0o600 });
  console.log(".env.local apunta al Supabase local. Reinicia `pnpm dev` si estaba abierto.");
}

async function main(comando: string | undefined) {
  if (comando === "setup") await setup();
  else if (comando === "sync-env") syncEnv();
  else throw new Error(`Comando desconocido: ${comando ?? "(ninguno)"}. Usa setup o sync-env.`);
}

main(process.argv[2]).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
