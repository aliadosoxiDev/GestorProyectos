/**
 * Ejecuta un comando contra la base de datos de un archivo de entorno,
 * después de validar que ese entorno es el esperado.
 *
 *   tsx scripts/con-entorno.ts <archivo .env> <no-produccion|produccion> <comando...>
 *
 * Las variables del archivo se pasan al comando y `ARCHIVO_ENTORNO` le dice a
 * drizzle.config.ts y al seed cuál cargar, para que ninguno complete lo que
 * falte con las de `.env.local`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";
import { validarOperacion } from "./guardia-entorno-db";

const [archivo, destino, ...comando] = process.argv.slice(2);

if (!archivo || comando.length === 0) {
  console.error("Uso: tsx scripts/con-entorno.ts <archivo .env> <no-produccion|produccion> <comando...>");
  process.exit(2);
}

const ruta = path.resolve(import.meta.dirname, "..", archivo);
if (!existsSync(ruta)) {
  console.error(`Falta ${archivo}. Créalo con su DB_ENVIRONMENT y DATABASE_URL antes de ejecutar este comando.`);
  process.exit(1);
}

const variables = parse(readFileSync(ruta));
const error = validarOperacion({
  destino,
  entorno: variables.DB_ENVIRONMENT,
  confirmacion: process.env.CONFIRMAR_PRODUCCION,
});
if (error) {
  console.error(error);
  process.exit(1);
}

console.log(`→ ${variables.DB_ENVIRONMENT} (${archivo}): ${comando.join(" ")}`);
const resultado = spawnSync(comando[0], comando.slice(1), {
  env: { ...process.env, ...variables, ARCHIVO_ENTORNO: archivo },
  stdio: "inherit",
});
if (resultado.error) {
  console.error(`No se pudo iniciar ${comando[0]}: ${resultado.error.message}`);
  process.exit(1);
}
process.exit(resultado.status ?? 1);
