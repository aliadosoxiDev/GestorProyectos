/**
 * Valida la documentación (`pnpm docs:check`, incluido en `pnpm quality`):
 *
 * - cada documento de `docs/` tiene un único título `#`;
 * - los enlaces Markdown locales apuntan a archivos que existen;
 * - las rutas citadas entre backticks (`.md` y de código) existen;
 * - `docs/README.md` enlaza todos los documentos de `docs/`.
 *
 * Revisa también el `README.md` y el `AGENTS.md` de la raíz, que no forman parte
 * del índice pero citan documentos y código, y son los que más se rompen al
 * mover archivos.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = "docs";
const ACOMPANANTES = ["README.md", "AGENTS.md"];

// Las extensiones que hacen que una cita entre backticks sea una ruta de código
// y no un paquete o un modelo: `drizzle-orm/pg-core`, `next/headers` o
// `anthropic/claude-sonnet-5-5` se escriben igual que una ruta y no son archivos.
const EXTENSIONES_DE_CODIGO = "ts|tsx|js|jsx|mjs|cjs|json|sql|ya?ml|sh|css|html|toml";

// Corchetes y paréntesis permitidos porque el App Router los usa en rutas
// reales (`src/app/(app)/proyectos/[id]/page.tsx`).
const RUTA_DE_CODIGO = new RegExp(`^[\\w@][\\w./@()\\[\\]-]*\\.(${EXTENSIONES_DE_CODIGO})$`);

/**
 * Citas a archivos que ya no existen y aun así son correctas, porque el
 * documento habla justamente de que se eliminaron. Es una lista y no una regla
 * para que agregar una entrada sea una decisión: lo normal es que una ruta que
 * no existe sea una que se movió y nadie actualizó. Cada ruta lista los
 * documentos donde vale, porque en cualquier otro es la ruta obsoleta que esta
 * comprobación busca.
 */
export const CITAS_DE_ARCHIVOS_ELIMINADOS = new Map<string, string[]>();

export function citaArchivoEliminado(
  ruta: string,
  documento: string,
  citas: Map<string, string[]> = CITAS_DE_ARCHIVOS_ELIMINADOS,
): boolean {
  return (citas.get(ruta) ?? []).includes(documento);
}

const aPosix = (ruta: string) => ruta.split(sep).join("/");

function archivosMarkdown(directorio: string): string[] {
  return readdirSync(directorio, { withFileTypes: true })
    .flatMap((entrada) => {
      const ruta = resolve(directorio, entrada.name);
      if (entrada.isDirectory()) return archivosMarkdown(ruta);
      return entrada.isFile() && entrada.name.endsWith(".md") ? [ruta] : [];
    })
    .sort();
}

/** Quita los bloques de código cercados: lo que hay dentro no es prosa ni enlaces. */
export function sinBloquesDeCodigo(markdown: string): string {
  let cerco: string | null = null;
  return markdown
    .split("\n")
    .map((linea) => {
      const marca = linea.match(/^\s*(`{3,}|~{3,})/);
      if (marca && cerco === null) {
        cerco = marca[1][0];
        return "";
      }
      if (marca && cerco === marca[1][0]) {
        cerco = null;
        return "";
      }
      return cerco === null ? linea : "";
    })
    .join("\n");
}

/** Un enlace Markdown solo funciona si es relativo al documento que lo contiene. */
function resolverEnlace(archivo: string, destino: string): string | null {
  const absoluto = resolve(dirname(archivo), destino);
  return existsSync(absoluto) ? absoluto : null;
}

/** Una ruta citada en prosa vale relativa al documento o a cualquiera de sus carpetas padre. */
function resolverCita(archivo: string, destino: string): string | null {
  for (let directorio = dirname(archivo); directorio.startsWith(RAIZ); directorio = dirname(directorio)) {
    const candidato = resolve(directorio, destino);
    if (existsSync(candidato)) return candidato;
    if (directorio === RAIZ) break;
  }
  return null;
}

export function destinosDeEnlaces(prosa: string): { crudo: string; destino: string }[] {
  const destinos: { crudo: string; destino: string }[] = [];
  for (const coincidencia of prosa.matchAll(/(?<!!)\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const crudo = coincidencia[1].replace(/^<|>$/g, "");
    if (crudo.startsWith("#") || /^[a-z][a-z\d+.-]*:/i.test(crudo)) continue;

    const sinAncla = crudo.split("#", 1)[0];
    let destino: string;
    try {
      destino = decodeURIComponent(sinAncla);
    } catch {
      destino = sinAncla;
    }
    if (destino) destinos.push({ crudo: coincidencia[1], destino });
  }
  return destinos;
}

export function rutasCitadas(prosa: string): { ruta: string; tipo: "doc" | "codigo" }[] {
  const rutas: { ruta: string; tipo: "doc" | "codigo" }[] = [];
  for (const coincidencia of prosa.matchAll(/`([^`\n]+)`/g)) {
    const cita = coincidencia[1].trim();
    if (!cita.includes("/")) continue;
    // Una elisión (`src/features/.../data/x.ts`) no pretende ser la ruta entera.
    if (cita.includes("...") || cita.includes("…")) continue;
    // Un comodín (`src/db/schema/*.ts`) describe un conjunto, no un archivo.
    if (cita.includes("*") || cita.includes("<")) continue;

    if (/^[\w@][\w./@-]*\.md$/.test(cita)) rutas.push({ ruta: cita, tipo: "doc" });
    else if (RUTA_DE_CODIGO.test(cita)) rutas.push({ ruta: cita, tipo: "codigo" });
  }
  return rutas;
}

let rutasDelRepo: string[] | null = null;

/**
 * Los archivos del repositorio, versionados o no todavía (documentar un archivo
 * y agregarlo son dos pasos), sin lo que ignora `.gitignore`.
 */
function archivosDelRepo(): string[] {
  if (rutasDelRepo) return rutasDelRepo;
  let salida: string;
  try {
    salida = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: RAIZ,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (causa) {
    throw new Error(
      "No se pudo listar el repositorio con `git ls-files`, que es contra lo que se validan las citas de código.",
      { cause: causa },
    );
  }
  rutasDelRepo = salida.split("\0").filter(Boolean);
  return rutasDelRepo;
}

/**
 * Una ruta de código se cita desde donde se lee: `features/chat/server/responder.ts`
 * sin el `src/`, o relativa al documento. Basta con que un archivo del repositorio
 * termine en la ruta citada, cortando por separador para que `estados.ts` no
 * valide a `otros-estados.ts`. Lo que se atrapa es la ruta que no existe en
 * ninguna parte, que es en lo que se convierte una cita cuando el archivo se
 * renombra o se borra.
 */
export function existeRutaDeCodigo(archivo: string, ruta: string, repo: string[] = archivosDelRepo()): boolean {
  if (resolverCita(archivo, ruta)) return true;
  return repo.some((r) => r === ruta || r.endsWith(`/${ruta}`));
}

/**
 * Si el documento registra un momento en vez de describir el estado actual:
 * los de `archivo/` e `incidentes/` y las series con fecha en el nombre (reglas
 * 3 y 6 de `docs/README.md`). Sus rutas de código quedan como estaban en su
 * fecha. Un plan no entra aunque lleve fecha: es trabajo abierto y sus rutas
 * describen el código de hoy, y una decisión vigente tampoco, porque sigue
 * explicando el código actual.
 */
export function registraUnMomento(documento: string): boolean {
  if (/(^|\/)(archivo|incidentes)\//.test(documento)) return true;
  if (/(^|\/)(planes|decisiones)\//.test(documento)) return false;
  return /(^|-)\d{4}-\d{2}(-|$)/.test(basename(documento, ".md"));
}

function validarDocumento(archivo: string, { tituloUnico }: { tituloUnico: boolean }, errores: string[]) {
  const documento = aPosix(relative(RAIZ, archivo));
  const prosa = sinBloquesDeCodigo(readFileSync(archivo, "utf8"));

  if (tituloUnico) {
    const titulos = prosa.match(/^# .+$/gm) ?? [];
    if (titulos.length !== 1) {
      errores.push(`${documento}: debe tener exactamente un título # fuera de bloques de código y tiene ${titulos.length}.`);
    }
  }

  for (const { crudo, destino } of destinosDeEnlaces(prosa)) {
    if (!resolverEnlace(archivo, destino)) errores.push(`${documento}: enlace local inexistente: ${crudo}`);
  }

  const historico = registraUnMomento(documento);
  for (const { ruta, tipo } of rutasCitadas(prosa)) {
    if (tipo === "doc") {
      if (!resolverCita(archivo, ruta)) errores.push(`${documento}: documento citado inexistente: \`${ruta}\``);
      continue;
    }
    if (historico || citaArchivoEliminado(ruta, documento)) continue;
    if (!existeRutaDeCodigo(archivo, ruta)) errores.push(`${documento}: ruta de código citada inexistente: \`${ruta}\``);
  }
}

function validarIndice(errores: string[]) {
  const raizDocs = resolve(RAIZ, DOCS);
  const indice = resolve(raizDocs, "README.md");
  const indexados = new Set(
    destinosDeEnlaces(sinBloquesDeCodigo(readFileSync(indice, "utf8")))
      .map(({ destino }) => resolverEnlace(indice, destino))
      .filter(Boolean),
  );
  for (const archivo of archivosMarkdown(raizDocs)) {
    if (archivo !== indice && !indexados.has(archivo)) {
      errores.push(`${DOCS}/README.md: falta enlazar ${aPosix(relative(raizDocs, archivo))} en el índice.`);
    }
  }
}

function ejecutar() {
  const errores: string[] = [];
  for (const archivo of archivosMarkdown(resolve(RAIZ, DOCS))) {
    validarDocumento(archivo, { tituloUnico: true }, errores);
  }
  validarIndice(errores);

  for (const nombre of ACOMPANANTES) {
    const archivo = resolve(RAIZ, nombre);
    // Si AGENTS.md fuera un symlink a otro archivo, validarlo duplicaría los errores.
    if (existsSync(archivo) && lstatSync(archivo).isFile()) {
      validarDocumento(archivo, { tituloUnico: false }, errores);
    }
  }

  if (errores.length > 0) {
    console.error("La documentación tiene errores:\n");
    for (const error of errores) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log("Documentación válida: títulos, enlaces, rutas citadas e índice completo.");
  }
}

// Solo corre como script: importarlo desde su test no valida nada.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ejecutar();
}
