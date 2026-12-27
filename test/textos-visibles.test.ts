/**
 * El texto que lee el usuario no usa raya (—), semirraya (–), punto y coma ni
 * interpunto (·). En una página en español la raya y el punto y coma se leen
 * como texto de máquina, y el interpunto separa datos que el espaciado ya
 * separa (`gap-x-*` en un contenedor flex, o `border-l` con `pl-*` si de verdad
 * hace falta una marca). En su lugar: un punto o una coma.
 *
 * Se revisan los textos de JSX y las cadenas del código que puede terminar en
 * pantalla (páginas, componentes, acciones, esquemas). Quedan fuera `data/`,
 * `server/`, la BD, Inngest, el almacén de archivos y la configuración de IA: ahí las cadenas son SQL,
 * prompts o mensajes de log. Tampoco los `*.glsl.ts`, que guardan shaders.
 * Los comentarios no son cadenas y escriben normal.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SRC = path.join(RAIZ, "src");

const PROHIBIDOS = /[—–;·]/;

const FUERA = [/\/data\//, /\/server\//, /^src\/db\//, /^src\/inngest\//, /^src\/lib\/ai\//, /^src\/lib\/documentos\//, /^src\/lib\/almacen\//, /\.test\.tsx?$/, /\.glsl\.ts$/];

/** Atributos JSX que no se muestran: sus valores son clases, rutas o claves. */
const ATRIBUTOS_TECNICOS = new Set([
  "className",
  "href",
  "src",
  "id",
  "key",
  "name",
  "type",
  "htmlFor",
  "accept",
  "pattern",
  "autoComplete",
  "method",
  "rel",
  "target",
  "style",
]);

const rel = (abs: string) => path.relative(RAIZ, abs).split(path.sep).join("/");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

function dentroDeAtributoTecnico(nodo: ts.Node): boolean {
  for (let p = nodo.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) return ATRIBUTOS_TECNICOS.has(p.name.getText());
  }
  return false;
}

function violaciones(archivo: string): string[] {
  const fuente = ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest, true);
  const encontradas: string[] = [];
  const visitar = (nodo: ts.Node): void => {
    if (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) return;
    const esTexto =
      ts.isJsxText(nodo) ||
      ts.isStringLiteral(nodo) ||
      ts.isNoSubstitutionTemplateLiteral(nodo) ||
      ts.isTemplateHead(nodo) ||
      ts.isTemplateMiddle(nodo) ||
      ts.isTemplateTail(nodo);
    if (esTexto && PROHIBIDOS.test(nodo.text) && !dentroDeAtributoTecnico(nodo)) {
      const { line } = fuente.getLineAndCharacterOfPosition(nodo.getStart());
      encontradas.push(`${rel(archivo)}:${line + 1} ${JSON.stringify(nodo.text.trim())}`);
    }
    ts.forEachChild(nodo, visitar);
  };
  visitar(fuente);
  return encontradas;
}

describe("textos visibles", () => {
  it("no usan raya, semirraya, punto y coma ni interpunto", () => {
    const revisados = archivos(SRC).filter((a) => !FUERA.some((r) => r.test(rel(a))));
    expect(revisados.length).toBeGreaterThan(0);
    expect(revisados.flatMap(violaciones)).toEqual([]);
  });
});
