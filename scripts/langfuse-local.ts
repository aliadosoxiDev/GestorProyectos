/**
 * Administra el Langfuse local (infra/langfuse/compose.yml).
 *
 *   tsx scripts/langfuse-local.ts start|stop|status|credentials|sync-env|unsync-env
 *
 * Solo toca `infra/langfuse/.env` (sus claves) y, con `sync-env`, tres variables de
 * `.env.local` después de comprobar que ese archivo apunta a la base y al
 * Supabase locales: así las trazas, que llevan el contenido de los documentos,
 * nunca se conectan con datos de otro entorno.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";

const raiz = path.resolve(import.meta.dirname, "..");
const carpeta = path.join(raiz, "infra/langfuse");
const entorno = path.join(carpeta, ".env");
const compose = path.join(carpeta, "compose.yml");
const entornoApp = path.join(raiz, ".env.local");
const PANEL = "http://localhost:3033";
const USUARIO = "local@aliadosoxi.test";

function crearEntorno() {
  if (existsSync(entorno)) return;
  const secreto = () => randomBytes(32).toString("hex");
  const valores = {
    POSTGRES_PASSWORD: secreto(),
    CLICKHOUSE_PASSWORD: secreto(),
    REDIS_AUTH: secreto(),
    MINIO_ROOT_PASSWORD: secreto(),
    SALT: secreto(),
    ENCRYPTION_KEY: secreto(),
    NEXTAUTH_SECRET: secreto(),
    LANGFUSE_PUBLIC_KEY: `pk-lf-${randomBytes(16).toString("hex")}`,
    LANGFUSE_SECRET_KEY: `sk-lf-${randomBytes(32).toString("hex")}`,
    LANGFUSE_LOCAL_PASSWORD: secreto(),
  };
  const contenido = Object.entries(valores).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  writeFileSync(entorno, contenido, { mode: 0o600, flag: "wx" });
  chmodSync(entorno, 0o600);
  console.log("Claves locales creadas en infra/langfuse/.env (ignorado por Git).");
}

function leerEntorno() {
  if (!existsSync(entorno)) throw new Error("Primero ejecuta `pnpm langfuse:start`.");
  return parse(readFileSync(entorno));
}

function esLocal(valor: string | undefined) {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(valor ?? "").hostname);
  } catch {
    return false;
  }
}

function sincronizarApp() {
  if (!existsSync(entornoApp)) {
    throw new Error("Falta `.env.local`. Créalo primero con `pnpm supabase:env`.");
  }
  let contenido = readFileSync(entornoApp, "utf8");
  const variables = parse(contenido);
  if (!esLocal(variables.DATABASE_URL) || !esLocal(variables.NEXT_PUBLIC_SUPABASE_URL)) {
    throw new Error("`.env.local` no apunta a Postgres y Supabase locales. No se conecta Langfuse a otro entorno.");
  }
  const valores = leerEntorno();
  const cambios = {
    LANGFUSE_BASE_URL: PANEL,
    LANGFUSE_PUBLIC_KEY: valores.LANGFUSE_PUBLIC_KEY,
    LANGFUSE_SECRET_KEY: valores.LANGFUSE_SECRET_KEY,
  };
  for (const [clave, valor] of Object.entries(cambios)) {
    const patron = new RegExp(`^${clave}=.*$`, "m");
    contenido = patron.test(contenido)
      ? contenido.replace(patron, `${clave}=${valor}`)
      : `${contenido.trimEnd()}\n${clave}=${valor}\n`;
  }
  writeFileSync(entornoApp, contenido);
  console.log(".env.local apunta a Langfuse local. Reinicia `pnpm dev` si estaba abierto.");
}

function quitarDeApp() {
  if (!existsSync(entornoApp)) return;
  const contenido = readFileSync(entornoApp, "utf8").replace(
    /^LANGFUSE_(BASE_URL|PUBLIC_KEY|SECRET_KEY)=.*\n?/gm,
    "",
  );
  writeFileSync(entornoApp, contenido);
  console.log("Variables de Langfuse quitadas de .env.local: la app deja de enviar trazas.");
}

function docker(accion: string[]) {
  const r = spawnSync("docker", ["compose", "--env-file", entorno, "-f", compose, ...accion], {
    cwd: carpeta,
    stdio: "inherit",
  });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function main(comando: string) {
  switch (comando) {
    case "start": {
      crearEntorno();
      const estado = docker(["up", "-d", "--wait"]);
      if (estado === 0) console.log(`Langfuse local: ${PANEL}. Acceso: pnpm langfuse:credentials`);
      return estado;
    }
    case "stop":
      leerEntorno();
      return docker(["down"]);
    case "status":
      leerEntorno();
      return docker(["ps"]);
    case "sync-env":
      sincronizarApp();
      return 0;
    case "unsync-env":
      quitarDeApp();
      return 0;
    case "credentials": {
      const valores = leerEntorno();
      console.log(`Panel: ${PANEL}\nUsuario: ${USUARIO}\nContraseña: ${valores.LANGFUSE_LOCAL_PASSWORD}`);
      return 0;
    }
    default:
      throw new Error(`Comando desconocido: ${comando}`);
  }
}

try {
  process.exitCode = main(process.argv[2] ?? "start");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
