/**
 * Indexa para la búsqueda en Postgres los textos del expediente que ya estaban
 * guardados: los extraídos antes de `fragmentos_documento` y los que cambiaron
 * de `VERSION_INDICE`. Lo nuevo se indexa solo al extraer.
 *
 *   pnpm expediente:indexar [--proyecto <id>]
 *   pnpm expediente:indexar:prod [--proyecto <id>]
 *
 * Solo las versiones vigentes con texto de la versión actual del extractor. Se
 * puede cortar y volver a correr: retoma las que faltan. Corre con
 * `--conditions=react-server` porque importa código con `server-only`.
 */
import { parseArgs } from "node:util";
import { versionesPorIndexar } from "../src/features/expediente/data/versiones-por-indexar";
import { indexarVersion } from "../src/features/expediente/server/indexar-texto";
import { VERSION_INDICE } from "../src/lib/ai/recuperacion";
import { VERSION_EXTRACCION } from "../src/lib/documentos/extraer-texto";

const { values } = parseArgs({ options: { proyecto: { type: "string" } } });

async function main() {
  const pendientes = await versionesPorIndexar({ extraccion: VERSION_EXTRACCION, indice: VERSION_INDICE, proyectoId: values.proyecto });
  console.log(`${pendientes.length} versiones por indexar.`);

  let fragmentos = 0;
  let omitidas = 0;
  const inicio = Date.now();
  for (const [i, versionId] of pendientes.entries()) {
    const guardados = await indexarVersion(versionId);
    if (guardados === null) omitidas++;
    else fragmentos += guardados;
    if ((i + 1) % 20 === 0 || i + 1 === pendientes.length) {
      console.log(`${i + 1}/${pendientes.length} versiones, ${fragmentos} fragmentos, ${Math.round((Date.now() - inicio) / 1000)} s`);
    }
  }
  if (omitidas) console.log(`${omitidas} versiones cambiaron o perdieron el texto mientras se indexaban: vuelve a correrlo.`);
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
