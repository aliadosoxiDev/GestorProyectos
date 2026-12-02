import { describe, expect, it } from "vitest";

import {
  citaArchivoEliminado,
  destinosDeEnlaces,
  existeRutaDeCodigo,
  registraUnMomento,
  rutasCitadas,
  sinBloquesDeCodigo,
} from "./revisar-docs";

describe("rutasCitadas", () => {
  it("distingue documentos, código y lo que no es una ruta", () => {
    const prosa =
      "Ver `docs/README.md`, `src/lib/auth.ts`, `src/app/(app)/proyectos/[id]/page.tsx`, " +
      "`next/headers`, `drizzle-orm/pg-core` y `pnpm db:generate`.";
    expect(rutasCitadas(prosa)).toEqual([
      { ruta: "docs/README.md", tipo: "doc" },
      { ruta: "src/lib/auth.ts", tipo: "codigo" },
      { ruta: "src/app/(app)/proyectos/[id]/page.tsx", tipo: "codigo" },
    ]);
  });

  it("no toma elisiones, comodines, plantillas ni rutas de otro repositorio", () => {
    const prosa =
      "`src/features/.../data/x.ts`, `src/features/…/data/x.ts`, `src/db/schema/*.ts`, " +
      "`features/<x>/data/crear.ts` y `licitarus:lib/chat/cierre.ts`.";
    expect(rutasCitadas(prosa)).toEqual([]);
  });
});

describe("destinosDeEnlaces", () => {
  it("toma los enlaces locales sin ancla y descarta externos, anclas e imágenes", () => {
    const prosa =
      "[a](decisiones/x.md#porque) [b](https://ejemplo.com) [c](#seccion) ![d](img.png) [e](mi%20doc.md)";
    expect(destinosDeEnlaces(prosa).map((d) => d.destino)).toEqual(["decisiones/x.md", "mi doc.md"]);
  });
});

describe("sinBloquesDeCodigo", () => {
  it("ignora títulos y enlaces dentro de un bloque cercado", () => {
    const markdown = "# Título\n```md\n# Otro\n[x](no-existe.md)\n```\ntexto";
    expect(sinBloquesDeCodigo(markdown)).toBe("# Título\n\n\n\n\ntexto");
  });
});

describe("existeRutaDeCodigo", () => {
  const repo = ["src/features/chat/server/responder.ts", "src/features/proyectos/estados.ts"];
  const documento = "/no/existe/docs/x.md";

  it("acepta la ruta completa o un sufijo que corta por separador", () => {
    expect(existeRutaDeCodigo(documento, "src/features/chat/server/responder.ts", repo)).toBe(true);
    expect(existeRutaDeCodigo(documento, "features/chat/server/responder.ts", repo)).toBe(true);
    expect(existeRutaDeCodigo(documento, "proyectos/estados.ts", repo)).toBe(true);
  });

  it("rechaza un sufijo que no empieza en un separador y la ruta que no existe", () => {
    expect(existeRutaDeCodigo(documento, "royectos/estados.ts", repo)).toBe(false);
    expect(existeRutaDeCodigo(documento, "features/chat/server/borrado.ts", repo)).toBe(false);
  });
});

describe("registraUnMomento", () => {
  it.each([
    ["docs/incidentes/2026-12-storage-subida-42p10.md", true],
    ["docs/archivo/refactor.md", true],
    ["docs/operaciones/2026-12-migracion.md", true],
    ["docs/planes/2026-12-chat-expediente-siguientes-fases.md", false],
    ["docs/decisiones/2026-12-chat-en-route-handler.md", false],
    ["docs/arquitectura/chat.md", false],
    ["docs/arquitectura/http2026-12x.md", false],
  ])("%s → %s", (documento, esperado) => {
    expect(registraUnMomento(documento)).toBe(esperado);
  });
});

describe("citaArchivoEliminado", () => {
  it("solo vale en los documentos declarados para esa ruta", () => {
    const citas = new Map([["src/lib/viejo.ts", ["docs/a.md", "docs/b.md"]]]);
    expect(citaArchivoEliminado("src/lib/viejo.ts", "docs/b.md", citas)).toBe(true);
    expect(citaArchivoEliminado("src/lib/viejo.ts", "docs/c.md", citas)).toBe(false);
  });
});
