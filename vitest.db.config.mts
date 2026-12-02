import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Tests contra un Postgres real (`*.db.test.ts`): `pnpm test:db`. No entran en
 * `pnpm test` porque necesitan el servidor levantado. Ver
 * `docs/operaciones/tests-contra-postgres.md`.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts", "test/**/*.db.test.ts"],
    globalSetup: ["./test/db/preparar-base.ts"],
    setupFiles: ["./test/db/antes-de-cada-archivo.ts"],
    // Comparten la base y la vacían antes de cada test: un archivo a la vez.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@test": path.resolve(import.meta.dirname, "test"),
      "server-only": path.resolve(import.meta.dirname, "test/mocks/server-only.ts"),
    },
  },
});
