/**
 * Reglas de estructura que el build hace cumplir, para que no dependan de la
 * memoria de nadie. Si una falla, lo normal es mover el código a su lugar;
 * cambiar las listas de este archivo es una decisión de diseño a propósito.
 *
 * Se lee el AST con TypeScript (no expresiones regulares sobre el texto) para
 * distinguir `import type`, que se borra al compilar y no acopla en ejecución.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SRC = path.join(RAIZ, "src");

/**
 * De qué otras features puede depender cada una. Toda carpeta nueva en
 * `src/features/` tiene que aparecer aquí. Mantenerlo acíclico: si dos
 * features se necesitan mutuamente, lo compartido va en una tercera.
 */
const DEPENDENCIAS: Record<string, readonly string[]> = {
  proyectos: [],
  // Verifica que el proyecto exista, reutiliza el tipo del detalle del proyecto
  // y el texto extraído de los documentos.
  evaluaciones: ["proyectos"],
  // Conversaciones con el asistente sobre el expediente de un proyecto o sobre
  // la cartera. Usa el texto extraído de los documentos y el detalle de los
  // proyectos, que guarda proyectos.
  chat: ["proyectos"],
};

/**
 * Lo único que puede importar en ejecución un módulo de `data/`: el ORM,
 * nuestro cliente y esquema, validación y builtins sin red. Un SDK de un
 * tercero (IA, Inngest, Storage) va en `server/`.
 */
const PERMITIDOS_EN_DATA = ["server-only", "drizzle-orm", "zod", "src/db", "src/db/schema"];
const BUILTINS_CON_RED = new Set(["http", "https", "http2", "net", "tls", "dgram", "dns", "child_process"]);

/** Módulos fuera de features que deben empezar con `import "server-only"`. */
const SERVIDOR_EN_LIB = ["src/db/index.ts", "src/env.ts", "src/lib/auth.ts", "src/lib/storage.ts"];

/* -------------------------------------------------------------------------- */

type Import = { especificador: string; destino: string | null; soloTipos: boolean };

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

const rel = (abs: string) => path.relative(RAIZ, abs).split(path.sep).join("/");

/** Ruta del repo sin extensión (`src/features/x/data/y`) o null si es un paquete. */
function resolver(desde: string, especificador: string): string | null {
  if (especificador.startsWith("@/")) return `src/${especificador.slice(2)}`;
  if (especificador.startsWith(".")) {
    return rel(path.resolve(path.dirname(desde), especificador)).replace(/\.tsx?$/, "");
  }
  return null;
}

const fuenteDe = (archivo: string) =>
  ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest, true);

/**
 * Todas las formas de cargar un módulo, en orden de aparición: `import`,
 * `export … from`, `import()` dinámico, `typeof import()` y `require()`. Una
 * forma que no se lee es una salida que no se vigila.
 */
function imports(archivo: string): Import[] {
  const lista: Import[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isCallExpression(nodo) &&
      (nodo.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(nodo.expression) && nodo.expression.text === "require")) &&
      nodo.arguments[0] &&
      ts.isStringLiteralLike(nodo.arguments[0])
    ) {
      const especificador = nodo.arguments[0].text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos: false });
    } else if (
      ts.isImportTypeNode(nodo) &&
      ts.isLiteralTypeNode(nodo.argument) &&
      ts.isStringLiteral(nodo.argument.literal)
    ) {
      const especificador = nodo.argument.literal.text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos: true });
    } else if (
      (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) &&
      nodo.moduleSpecifier &&
      ts.isStringLiteral(nodo.moduleSpecifier)
    ) {
      const soloTipos = ts.isImportDeclaration(nodo)
        ? Boolean(
            nodo.importClause?.isTypeOnly ||
              (nodo.importClause?.namedBindings &&
                ts.isNamedImports(nodo.importClause.namedBindings) &&
                !nodo.importClause.name &&
                nodo.importClause.namedBindings.elements.length > 0 &&
                nodo.importClause.namedBindings.elements.every((e) => e.isTypeOnly)),
          )
        : nodo.isTypeOnly;
      const especificador = nodo.moduleSpecifier.text;
      lista.push({ especificador, destino: resolver(archivo, especificador), soloTipos });
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuenteDe(archivo));
  return lista;
}

/**
 * Globales que abren una conexión sin importar nada: se saltarían la lista de
 * PERMITIDOS_EN_DATA. Se buscan como identificadores, no como texto, para no
 * confundirlos con un comentario o un nombre de propiedad (`x.fetch`).
 */
const GLOBALES_DE_RED = new Set(["fetch", "WebSocket", "EventSource", "XMLHttpRequest", "navigator"]);

function globalesDeRed(archivo: string): string[] {
  const usados: string[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (
      ts.isIdentifier(nodo) &&
      GLOBALES_DE_RED.has(nodo.text) &&
      !(ts.isPropertyAccessExpression(nodo.parent) && nodo.parent.name === nodo) &&
      !(ts.isPropertyAssignment(nodo.parent) && nodo.parent.name === nodo)
    ) {
      usados.push(nodo.text);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuenteDe(archivo));
  return usados;
}

const featureDe = (ruta: string) => ruta.match(/^src\/features\/([^/]+)\//)?.[1] ?? null;

const TODOS = archivos(SRC);
const DE_FEATURES = TODOS.filter((a) => rel(a).startsWith("src/features/"));
/** Lo que se despliega de `data/`: sus tests importan Vitest y fixtures, y no salen del repo. */
const DE_DATA = DE_FEATURES.filter((a) => /\/data\//.test(rel(a)) && !/\.test\.tsx?$/.test(a));

/* -------------------------------------------------------------------------- */

describe("arquitectura", () => {
  it("toda feature está declarada en DEPENDENCIAS", () => {
    const features = readdirSync(path.join(SRC, "features")).filter((n) =>
      statSync(path.join(SRC, "features", n)).isDirectory(),
    );
    expect(features.filter((f) => !(f in DEPENDENCIAS))).toEqual([]);
  });

  it("las features solo dependen de las declaradas", () => {
    const violaciones = DE_FEATURES.flatMap((archivo) => {
      const propia = featureDe(rel(archivo))!;
      return imports(archivo)
        .map((i) => featureDe(`${i.destino ?? ""}/`))
        .filter((otra): otra is string => otra !== null && otra !== propia && !DEPENDENCIAS[propia]?.includes(otra))
        .map((otra) => `${rel(archivo)} → features/${otra}`);
    });
    expect(violaciones).toEqual([]);
  });

  it("data/ y server/ empiezan con import \"server-only\"", () => {
    const servidor = [
      ...DE_FEATURES.filter((a) => /\/(data|server)\//.test(rel(a)) && !a.endsWith(".test.ts")),
      ...SERVIDOR_EN_LIB.map((r) => path.join(RAIZ, r)),
    ];
    const sinMarca = servidor.filter((a) => imports(a)[0]?.especificador !== "server-only").map(rel);
    expect(sinMarca).toEqual([]);
  });

  it("data/ solo habla con nuestra base de datos", () => {
    const violaciones = DE_DATA.flatMap((archivo) => {
      const carpeta = path.posix.dirname(rel(archivo));
      return imports(archivo)
        .filter((i) => !i.soloTipos)
        .filter(({ especificador, destino }) => {
          if (destino) return !(PERMITIDOS_EN_DATA.includes(destino) || path.posix.dirname(destino) === carpeta);
          const paquete = especificador.startsWith("@")
            ? especificador.split("/").slice(0, 2).join("/")
            : especificador.split("/")[0];
          if (isBuiltin(especificador)) return BUILTINS_CON_RED.has(especificador.replace(/^node:/, ""));
          return !PERMITIDOS_EN_DATA.includes(paquete);
        })
        .map((i) => `${rel(archivo)} → ${i.especificador}`);
    });
    expect(violaciones).toEqual([]);
  });

  it("data/ no usa globales de red", () => {
    const violaciones = DE_DATA.flatMap((archivo) =>
      globalesDeRed(archivo).map((g) => `${rel(archivo)} → ${g}`),
    );
    expect(violaciones).toEqual([]);
  });

  it("quien importa data/ desde una ruta o una acción valida la sesión", () => {
    // Inngest y los módulos de features corren detrás de un punto de entrada
    // que ya validó; las páginas, rutas y Server Actions son ese punto.
    const entradas = TODOS.filter((a) => rel(a).startsWith("src/app/") || /\/actions\.ts$/.test(a));
    const sinSesion = entradas
      .filter((a) => imports(a).some((i) => !i.soloTipos && /^src\/features\/[^/]+\/data\//.test(i.destino ?? "")))
      .filter((a) => !readFileSync(a, "utf8").includes("requireUser("))
      .map(rel);
    expect(sinSesion).toEqual([]);
  });

  it("cada Server Action exportada llama a requireUser()", () => {
    const acciones = DE_FEATURES.filter((a) => a.endsWith("/actions.ts"));
    const sinSesion = acciones.flatMap((archivo) => {
      const fuente = ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest, true);
      return fuente.statements
        .filter(ts.isFunctionDeclaration)
        .filter((f) => f.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
        .filter((f) => !f.body?.getText().includes("requireUser("))
        .map((f) => `${rel(archivo)}: ${f.name?.text}`);
    });
    expect(acciones.length).toBeGreaterThan(0);
    expect(sinSesion).toEqual([]);
  });

  it("no hay archivos barril en features", () => {
    expect(DE_FEATURES.filter((a) => /\/index\.tsx?$/.test(a)).map(rel)).toEqual([]);
  });
});
