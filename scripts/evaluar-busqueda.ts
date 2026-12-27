/**
 * Mide el buscador sin modelo: si el documento que responde cada pregunta de
 * `test/fixtures/chat-internet.json` sale entre los resultados que ve Hugo.
 *
 *   pnpm eval:busqueda-web [--solo id] [--pausa 3] [--tavily]
 *
 * Usa SearXNG. Con `--tavily` consulta también Tavily, que gasta un crédito por
 * pregunta. La pausa entre consultas evita que los motores bloqueen a SearXNG.
 * Termina con error si alguna consulta falla o no trae resultados: un buscador
 * caído no debe pasar por uno que no encontró nada.
 */
import { readFile } from "node:fs/promises";
import { setTimeout as esperar } from "node:timers/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { env } from "../src/env";
import { buscarEnSearxng, buscarEnTavily } from "../src/lib/ai/herramientas/busqueda-local";
import { datosAbiertos } from "../src/lib/ai/herramientas/datos-abiertos";

const { values } = parseArgs({
  options: {
    solo: { type: "string", multiple: true },
    pausa: { type: "string", default: "3" },
    tavily: { type: "boolean", default: false },
  },
});

const casos = z.object({
  preguntas: z.array(z.object({
    id: z.string(),
    /** Las preguntas sin respuesta pública no la traen: solo se miden con Hugo. */
    busqueda: z.object({
      consulta: z.string(),
      /** Expresión que reconoce el documento correcto en la URL, el título o el extracto. */
      documento: z.string(),
      sitios: z.array(z.string()).min(1),
    }).optional(),
  })),
});

type Buscar = (consulta: string, dominios: string[]) => ReturnType<typeof buscarEnSearxng>;

async function medir(nombre: string, buscar: Buscar, preguntas: z.infer<typeof casos>["preguntas"]) {
  let encontrados = 0;
  let fallidas = 0;
  let medidas = 0;
  console.log(`\n${nombre}`);
  for (const { id, busqueda } of preguntas) {
    if (!busqueda) continue;
    if (medidas++ > 0) await esperar(Number(values.pausa) * 1000);
    const documento = new RegExp(busqueda.documento, "i");
    const inicio = Date.now();
    try {
      const filas = await buscar(busqueda.consulta, busqueda.sitios);
      if (filas.length === 0) throw new Error("Sin resultados");
      const puesto = filas.findIndex((r) => documento.test(`${r.url} ${r.titulo} ${r.extracto}`)) + 1;
      if (puesto) encontrados++;
      console.log(`  ${puesto ? `puesto ${puesto}` : "NO SALE "}  ${id}, ${filas.length} resultados, ${Date.now() - inicio} ms${puesto ? `, ${filas[puesto - 1].url}` : ""}`);
    } catch (error) {
      fallidas++;
      console.log(`  FALLÓ     ${id}, ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  console.log(`  Documento correcto entre los resultados: ${encontrados} de ${medidas}. Consultas fallidas: ${fallidas}`);
  if (fallidas || medidas === 0) process.exitCode = 1;
}

async function main() {
  const { preguntas: todas } = casos.parse(JSON.parse(await readFile("test/fixtures/chat-internet.json", "utf8")));
  const preguntas = values.solo ? todas.filter((p) => values.solo!.includes(p.id)) : todas;
  const { SEARXNG_URL, TAVILY_API_KEY } = env;
  if (!SEARXNG_URL && !values.tavily) throw new Error("Falta SEARXNG_URL");
  if (values.tavily && !TAVILY_API_KEY) throw new Error("Falta TAVILY_API_KEY");
  if (SEARXNG_URL) await medir("SearXNG", (consulta, dominios) => buscarEnSearxng(consulta, SEARXNG_URL, { dominios }), preguntas);
  if (values.tavily) await medir("Tavily", (consulta, dominios) => buscarEnTavily(consulta, TAVILY_API_KEY!, { dominios }), preguntas);

  if (values.solo) return;
  const [catalogo, filas] = await Promise.all([datosAbiertos("matricula"), datosAbiertos("Mocoa", "jbjy-vk9h")]);
  console.log("\nDatos Abiertos");
  for (const doc of [catalogo, filas]) console.log(`  ${doc.titulo}: ${doc.paginas[0].split("\n").filter(Boolean).length} filas`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
