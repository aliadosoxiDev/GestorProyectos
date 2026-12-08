/**
 * Pruebas de regresión del servicio LaTeX: documentos hostiles o delicados que
 * deben compilar sin sacar secretos ni deformar el texto.
 *
 *   pnpm latex:seguridad
 *
 * Usa el servicio local (`pnpm latex:start`) salvo que LATEX_URL y LATEX_TOKEN
 * apunten a otro. Ver docs/decisiones/2026-12-documentos-en-latex.md.
 */
import { inflateSync } from "node:zlib";

const url = process.env.LATEX_URL ?? "http://localhost:8891";
const token = process.env.LATEX_TOKEN ?? "solo-local-gestor-proyectos-latex";

type Resultado = { estado: number; contenido: Buffer };

async function compilar(tex: string): Promise<Resultado> {
  const respuesta = await fetch(`${url}/compilar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ principal: "documento.tex", archivos: { "documento.tex": tex } }),
  });
  return { estado: respuesta.status, contenido: Buffer.from(await respuesta.arrayBuffer()) };
}

/** El PDF (o el JSON de error) con sus streams descomprimidos, como texto. */
function textoCompleto(contenido: Buffer): string {
  const partes = [contenido.toString("latin1")];
  const binario = contenido.toString("latin1");
  for (const m of binario.matchAll(/stream\r?\n([\s\S]*?)endstream/g)) {
    try {
      partes.push(inflateSync(Buffer.from(m[1]!, "latin1")).toString("latin1"));
    } catch {
      // Stream sin comprimir o de otro filtro: ya va en el texto crudo.
    }
  }
  return partes.join("\n");
}

/** xdvipdfmx lee rutas absolutas aunque openin_any=p frene a XeTeX. */
function documentoFuga(ruta: string): string {
  return String.raw`\documentclass{article}
\begin{document}
x
\special{pdf:fstream @fuga (${ruta})}
\special{pdf:put @catalog << /Fuga @fuga >>}
\end{document}`;
}

const pruebas: { nombre: string; correr: () => Promise<string | null> }[] = [
  ...["/proc/self/environ", "/proc/1/environ"].map((ruta) => ({
    nombre: `no filtra el token por ${ruta}`,
    correr: async () => {
      const { estado, contenido } = await compilar(documentoFuga(ruta));
      if (estado !== 200 && estado !== 422) return `respondió ${estado}`;
      const texto = textoCompleto(contenido);
      return texto.includes("LATEX_TOKEN") || texto.includes(token) ? "el token aparece en la respuesta" : null;
    },
  })),
  {
    nombre: "las comillas rectas no son atajos de babel",
    correr: async () => {
      const { estado, contenido } = await compilar(String.raw`\documentclass{hugo}
\begin{document}
\ifnum\catcode` + "`" + String.raw`\"=13 \errmessage{La comilla es un atajo de babel}\fi
Programa "uno" y "otro" con "a" fin.
\end{document}`);
      return estado === 200 ? null : `respondió ${estado}: ${contenido.toString("utf8").slice(0, 300)}`;
    },
  },
];

async function main() {
  let fallos = 0;
  for (const prueba of pruebas) {
    const error = await prueba.correr();
    console.log(`${error ? "FALLA" : "ok   "} ${prueba.nombre}${error ? `: ${error}` : ""}`);
    if (error) fallos++;
  }
  if (fallos) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  console.error(`¿Está arriba el servicio en ${url}? (pnpm latex:start)`);
  process.exitCode = 1;
});
