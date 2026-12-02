/**
 * Integridad del historial de migraciones de Drizzle. El migrador salta en
 * silencio cualquier entrada cuyo `when` sea anterior a la última migración
 * aplicada, así que un journal editado a mano o fuera de orden deja una
 * migración sin correr y nadie se entera. Para SQL escrito a mano se usa
 * `pnpm db:generate:custom`, que crea la entrada con su journal y snapshot.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DRIZZLE = path.resolve(import.meta.dirname, "..", "drizzle");

type Entrada = { idx: number; when: number; tag: string };

const journal: { entries: Entrada[] } = JSON.parse(
  readFileSync(path.join(DRIZZLE, "meta", "_journal.json"), "utf8"),
);

describe("historial de migraciones", () => {
  it("cada entrada del journal tiene su .sql y su snapshot", () => {
    const faltantes = journal.entries.flatMap((e) => {
      const prefijo = e.tag.split("_")[0];
      return [
        existsSync(path.join(DRIZZLE, `${e.tag}.sql`)) ? null : `${e.tag}.sql`,
        existsSync(path.join(DRIZZLE, "meta", `${prefijo}_snapshot.json`)) ? null : `${prefijo}_snapshot.json`,
      ].filter((x) => x !== null);
    });
    expect(faltantes).toEqual([]);
  });

  it("cada .sql está registrado en el journal", () => {
    const tags = new Set(journal.entries.map((e) => e.tag));
    const sueltos = readdirSync(DRIZZLE)
      .filter((f) => f.endsWith(".sql"))
      .filter((f) => !tags.has(f.replace(/\.sql$/, "")));
    expect(sueltos).toEqual([]);
  });

  it("los idx son consecutivos desde 0", () => {
    expect(journal.entries.map((e) => e.idx)).toEqual(journal.entries.map((_, i) => i));
  });

  it("los `when` crecen estrictamente", () => {
    const desordenadas = journal.entries.filter((e, i) => i > 0 && e.when <= journal.entries[i - 1].when);
    expect(desordenadas.map((e) => e.tag)).toEqual([]);
  });
});
