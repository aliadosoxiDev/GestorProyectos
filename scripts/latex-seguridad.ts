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

type Resultado = { estado: number; contenido: Buffer; avisos: string | null };

async function compilar(tex: string): Promise<Resultado> {
  const respuesta = await fetch(`${url}/compilar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ principal: "documento.tex", archivos: { "documento.tex": tex } }),
  });
  return { estado: respuesta.status, contenido: Buffer.from(await respuesta.arrayBuffer()), avisos: respuesta.headers.get("x-latex-avisos") };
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
    nombre: "compila de a un documento: no hay otro trabajo que leer por /proc",
    correr: async () => {
      // Gasta un par de segundos para que las dos solicitudes se crucen.
      const lento = String.raw`\documentclass{article}\begin{document}
\newcount\n\loop\advance\n1 \ifnum\n<60000000 \repeat x\end{document}`;
      const estados = (await Promise.all([compilar(lento), compilar(lento)])).map((r) => r.estado).sort();
      return estados.join() === "200,503" ? null : `respondió ${estados.join(" y ")} en lugar de 200 y 503`;
    },
  },
  {
    nombre: "avisa lo que compila pero se sale del margen",
    correr: async () => {
      const { avisos } = await compilar(String.raw`\documentclass{article}\begin{document}\noindent\rule{30cm}{1pt}\end{document}`);
      return avisos?.includes("del ancho") ? null : `avisos: ${avisos}`;
    },
  },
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
  {
    nombre: "los árboles anchos se ajustan al ancho de la página",
    correr: async () => {
      const ramas = Array.from({ length: 7 }, (_, i) => `[{Rama paralela número ${i + 1} del diagnóstico}]`).join(" ");
      const { estado, contenido } = await compilar(String.raw`\documentclass{hugo}
\newif\ifescalo
\let\resizeboxoriginal\resizebox
\renewcommand\resizebox[3]{\global\escalotrue\resizeboxoriginal{#1}{#2}{#3}}
\begin{document}
\arbolproblemas{Problema central del proyecto}{${ramas}}{${ramas}}
\ifescalo\else\errmessage{El arbol ancho no se escalo al ancho de linea}\fi
\global\escalofalse
\arbolproblemas{Problema acotado}{[{Un efecto}]}{[{Una causa}]}
\ifescalo\errmessage{El arbol chico no debia escalarse}\fi
\end{document}`);
      return estado === 200 ? null : `respondió ${estado}: ${contenido.toString("utf8").slice(0, 300)}`;
    },
  },
  {
    nombre: "reporta errores ocurridos dentro de paquetes o de la clase",
    correr: async () => {
      const { estado, contenido } = await compilar(String.raw`\documentclass{hugo}
\usepackage[opcioninexistente]{geometry}
\begin{document}
x
\end{document}`);
      if (estado !== 422) return `respondió ${estado}`;
      const cuerpo = JSON.parse(contenido.toString("utf8")) as {
        errores: { archivo: string | null; linea: number | null; mensaje: string }[];
      };
      const primero = cuerpo.errores[0];
      if (!primero) return "la lista de errores llegó vacía";
      if (primero.archivo?.includes("/")) return `filtró ruta interna del contenedor: ${primero.archivo}`;
      return null;
    },
  },
  {
    nombre: "rechaza solicitudes cuyo cuerpo supera el tope HTTP",
    correr: async () => {
      const gigante = "a".repeat(37 * 1024 * 1024);
      const { estado } = await compilar(gigante);
      return estado === 413 ? null : `respondió ${estado} en lugar de 413`;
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
