/**
 * Prepara la base de los tests contra Postgres (`*.db.test.ts`, `pnpm test:db`).
 *
 * Nunca usa una base existente: crea una nueva y vacía en el servidor de
 * `TEST_DATABASE_URL`, le aplica las migraciones de `drizzle/` (las mismas que
 * producción, así que cada corrida prueba también que el esquema migra desde
 * cero) y la borra al terminar. La base de desarrollo que vive en ese mismo
 * servidor no se toca.
 *
 * Cómo se crea y por qué solo en un servidor local: `base-temporal.ts`.
 */
import type { TestProject } from "vitest/node";
import { borrarBase, crearBaseMigrada } from "./base-temporal";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function preparar(project: TestProject) {
  const nombre = `gestor_test_${process.pid}_${Date.now()}`;
  project.provide("databaseUrl", await crearBaseMigrada(nombre));
  return async () => {
    await borrarBase(nombre);
  };
}
