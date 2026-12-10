/**
 * Compila el documento de prueba de `services/latex/ejemplo/` con el servicio LaTeX.
 *
 *   pnpm latex:piloto [carpeta-de-salida]
 *
 * Usa el servicio local (`pnpm latex:start`) salvo que LATEX_URL y LATEX_TOKEN
 * apunten a otro. Deja el PDF en `services/latex/ejemplo/documento.pdf` o en la carpeta
 * indicada, y si no compila muestra los errores con archivo y línea.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const ejemplo = path.join(raiz, "services/latex/ejemplo");
const url = process.env.LATEX_URL ?? "http://localhost:8891";
const token = process.env.LATEX_TOKEN ?? "solo-local-gestor-proyectos-latex";

type ErrorLatex = { archivo: string | null; linea: number | null; mensaje: string };

/** Los .tex del ejemplo con su ruta relativa, que es la que ve LaTeX. */
async function archivosTex(): Promise<Record<string, string>> {
  const entradas = await readdir(ejemplo, { recursive: true, withFileTypes: true });
  const archivos: Record<string, string> = {};
  for (const entrada of entradas) {
    if (!entrada.isFile() || !entrada.name.endsWith(".tex")) continue;
    const absoluta = path.join(entrada.parentPath, entrada.name);
    archivos[path.relative(ejemplo, absoluta).split(path.sep).join("/")] = await readFile(absoluta, "utf8");
  }
  return archivos;
}

async function main() {
  const destino = path.resolve(process.argv[2] ?? ejemplo, "documento.pdf");
  const inicio = performance.now();
  const respuesta = await fetch(`${url}/compilar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ principal: "documento.tex", archivos: await archivosTex() }),
  });
  const segundos = ((performance.now() - inicio) / 1000).toFixed(1);

  if (respuesta.ok) {
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, Buffer.from(await respuesta.arrayBuffer()));
    console.log(`PDF en ${path.relative(process.cwd(), destino)} (${segundos} s)`);
    return;
  }
  if (respuesta.status === 422) {
    const { errores } = (await respuesta.json()) as { errores: ErrorLatex[] };
    console.error(`No compiló (${segundos} s):`);
    for (const e of errores) console.error(`  ${e.archivo ?? "?"}:${e.linea ?? "?"} ${e.mensaje}`);
  } else {
    console.error(`El servicio respondió ${respuesta.status}: ${await respuesta.text()}`);
  }
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  console.error(`¿Está arriba el servicio en ${url}? (pnpm latex:start)`);
  process.exitCode = 1;
});
