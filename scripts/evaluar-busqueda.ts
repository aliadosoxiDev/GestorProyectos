import { env } from "../src/env";
import { buscarEnSearxng, buscarEnTavily, esOficial } from "../src/lib/ai/herramientas/busqueda-local";
import { datosAbiertos } from "../src/lib/ai/herramientas/datos-abiertos";

const casos = [
  ["Matrícula", "matrícula escolar por municipio Colombia MEN", /matr[ií]cula/i],
  ["Contratos", "SECOP II contratos electrónicos Colombia", /secop/i],
  ["Territorio", "Mocoa Putumayo plan de desarrollo municipal 2024 2027", /mocoa/i],
] as const;

async function evaluar() {
  const { TAVILY_API_KEY, SEARXNG_URL } = env;
  for (const [caso, consulta, tema] of casos) {
    for (const proveedor of ["Tavily", "SearXNG"]) {
      const inicio = Date.now();
      try {
        const filas = proveedor === "Tavily"
          ? TAVILY_API_KEY && await buscarEnTavily(consulta, TAVILY_API_KEY)
          : SEARXNG_URL && await buscarEnSearxng(consulta, SEARXNG_URL);
        if (!filas) continue;
        const oficiales = filas.filter((r) => esOficial(r.url) && tema.test(r.titulo + " " + r.extracto));
        console.log({ caso, proveedor, ms: Date.now() - inicio, resultados: filas.length,
          oficialesConTermino: oficiales.length, urls: oficiales.map((r) => r.url) });
      } catch {
        console.error({ caso, proveedor, ms: Date.now() - inicio, error: "Consulta fallida" });
        process.exitCode = 1;
      }
    }
  }
  for (const [consulta, conjunto] of [["matricula"], ["Mocoa", "jbjy-vk9h"]]) {
    const inicio = Date.now();
    const doc = await datosAbiertos(consulta, conjunto);
    console.log({ fuente: doc.titulo, ms: Date.now() - inicio, filas: doc.paginas[0].split("\n").filter(Boolean).length });
  }
}
void evaluar();
