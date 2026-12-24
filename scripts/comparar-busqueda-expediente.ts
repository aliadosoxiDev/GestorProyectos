/**
 * Compara la búsqueda del expediente en Postgres (`buscarFragmentos`) con la
 * búsqueda en memoria, sobre un proyecto real y sin embeddings (solo BM25):
 *
 *   pnpm eval:busqueda-expediente [casos.json] [--consulta "texto"]…
 *
 * Por consulta reporta cuántos de los 8 primeros comparte Postgres con la
 * memoria de lo mismo que se indexa (debe ser igual salvo empates) y con la
 * memoria actual (que también indexa el interior de los catálogos), y los
 * milisegundos. Las consultas son las preguntas de los casos de `eval:chat`
 * más las que se pasen con `--consulta`. Solo lee.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { expedienteConMetadatos } from "../src/db/expediente";
import { buscarFragmentos } from "../src/features/expediente/server/buscar-fragmentos";
import { expedienteBuscable } from "../src/features/expediente/server/leer-documento-expediente";
import { buscadorDe, type Tramo } from "../src/lib/ai/recuperacion";
import { casosChat } from "./calificar-respuesta";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { consulta: { type: "string", multiple: true }, proyecto: { type: "string" } },
});

/** Consultas cortas como las que escribe Hugo, además de las preguntas de los casos. */
const CONSULTAS_HUGO = [
  "sedes focalizadas Quinchía",
  "velocidad de internet nula",
  "matrícula sedes educativas",
  "cotización acuerdo marco de precios",
  "valor total del proyecto",
  "decreto calamidad pública",
  "cronograma de ejecución",
  "perfil de velocidad 4G",
  "Santa Rosa de Cabal equipos",
  "certificado de disponibilidad presupuestal",
];

const clave = (t: Tramo) => `${t.documento}:${t.desde}`;
const comunes = (a: Tramo[], b: Tramo[]) => a.filter((t) => b.some((u) => clave(u) === clave(t))).length;
const mismoOrden = (a: Tramo[], b: Tramo[]) => a.length === b.length && a.every((t, i) => clave(t) === clave(b[i]));

async function main() {
  const casos = positionals[0] ? casosChat.parse(JSON.parse(readFileSync(positionals[0], "utf8"))) : null;
  const proyectoId = values.proyecto ?? casos?.proyectoId;
  if (!proyectoId) throw new Error("Falta el proyecto: pasa un archivo de casos o --proyecto <id>");
  const consultas = [...(casos?.preguntas.map((p) => p.pregunta) ?? []), ...CONSULTAS_HUGO, ...(values.consulta ?? [])];

  const expediente = expedienteBuscable(await expedienteConMetadatos(proyectoId));
  const { indexadas } = expediente;
  if (!indexadas) throw new Error("Hay textos sin indexar: corre pnpm expediente:indexar");
  let inicio = Date.now();
  const textos = await expediente.textos(expediente.buscables);
  const cargar = Date.now() - inicio;
  const caracteres = textos.reduce((t, x) => t + x.texto.length, 0);
  console.log(`${textos.length} textos, ${(caracteres / 1e6).toFixed(1)} millones de caracteres, cargados en ${cargar} ms.`);

  const actual = buscadorDe(textos);
  const igual = buscadorDe(textos, { soloIndexables: true });
  const tiempos = { actual: 0, igual: 0, postgres: 0 };
  let identicas = 0;
  for (const [i, consulta] of consultas.entries()) {
    inicio = Date.now();
    const a = (await actual(consulta, 8, null)).resultados;
    const ta = Date.now() - inicio;
    inicio = Date.now();
    const m = (await igual(consulta, 8, null)).resultados;
    const tm = Date.now() - inicio;
    inicio = Date.now();
    const p = (await buscarFragmentos(indexadas, consulta, 8, null)).resultados;
    const tp = Date.now() - inicio;
    // La primera consulta de cada buscador en memoria incluye armar el índice.
    tiempos.actual += ta;
    tiempos.igual += tm;
    tiempos.postgres += tp;
    if (mismoOrden(p, m)) identicas++;
    console.log(
      `${mismoOrden(p, m) ? "=" : "≠"} ${comunes(p, m)}/${m.length} igual, ${comunes(p, a)}/${a.length} actual, ` +
      `${tp} ms Postgres, ${i === 0 ? `${ta} y ${tm} ms (con el índice)` : `${ta} y ${tm} ms`} memoria. ${consulta.slice(0, 80)}`,
    );
    if (!mismoOrden(p, m)) {
      console.log(`    memoria:  ${m.map((t) => `${t.titulo.slice(0, 30)}@${t.desde}`).join(", ")}`);
      console.log(`    postgres: ${p.map((t) => `${t.titulo.slice(0, 30)}@${t.desde}`).join(", ")}`);
    }
  }
  console.log(
    `${identicas} de ${consultas.length} con el mismo orden que la memoria de lo indexado. ` +
    `Total: ${tiempos.postgres} ms Postgres, ${tiempos.igual} ms memoria indexable, ${tiempos.actual} ms memoria actual (sin contar la carga del texto).`,
  );
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
