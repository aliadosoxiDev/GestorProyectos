/** Un pedido con un modelo, en su propia base: `node scripts/mcp-prueba/uno.mts <pedido> <modelo> <carpeta>`. Lo lanza `correr.mts`. */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { conversar } from "./claude.mts";
import { montar } from "./montar.mts";
import { PEDIDOS } from "./pedidos.ts";

const [nombre, modelo, carpeta] = process.argv.slice(2);
const pedido = PEDIDOS[nombre];
if (!pedido) throw new Error(`No hay un pedido «${nombre}». Hay: ${Object.keys(PEDIDOS).join(", ")}.`);

await mkdir(carpeta, { recursive: true });
const m = await montar({ casos: pedido.casos, carpeta, variante: pedido.variante });
// Si se corta a la mitad, la base no se queda.
process.once("SIGTERM", () => void m.cerrar().finally(() => process.exit(1)));
try {
  const [antes, vecinoAntes] = await m.fotos();
  const c = await conversar({ url: m.url, modelo, turnos: pedido.turnos, skills: m.skills, esperaEntreTurnos: pedido.esperaEntreTurnos });
  const [despues, vecinoDespues] = await m.fotos();

  // Lo entregado se copia aparte para abrirlo, y su texto se lee con el extractor de la app.
  const textos: Record<string, string> = {};
  for (const ruta of despues.generados.filter((r) => !r.endsWith(".json"))) {
    const bytes = new Uint8Array(await readFile(path.join(m.archivos, ruta)));
    await copyFile(path.join(m.archivos, ruta), path.join(carpeta, path.basename(ruta)));
    textos[path.basename(ruta)] = await m.textoDe(path.basename(ruta), bytes);
  }
  const revision = pedido.revisar({ antes, despues, vecinoAntes, vecinoDespues, respuestas: c.respuestas, textos });
  const abiertas = [...new Set(c.skills)];
  if (pedido.skill !== undefined) {
    const bien = pedido.skill === null ? abiertas.length === 0 : abiertas.length === 1 && abiertas[0] === pedido.skill;
    revision.push({ punto: pedido.skill ? `Abrió la skill ${pedido.skill}` : "No abrió ninguna skill", bien, ...(bien ? {} : { hallado: abiertas }) });
  }
  const resumen = {
    pedido: nombre, modelo, bien: revision.every((r) => r.bien), revision, skills: abiertas,
    llamadas: m.llamadas.length, rechazos: m.llamadas.filter((l) => l.error).map((l) => ({ herramienta: l.herramienta, respuesta: l.respuesta.slice(0, 1500) })),
    secuencia: m.llamadas.map((l) => `${l.herramienta}${l.error ? " (rechazada)" : ""}`), leidos: m.llamadas.reduce((t, l) => t + l.respuesta.length, 0),
    segundos: Math.round(c.ms / 1000), uso: c.uso, ventana: c.ventana, eventos: despues.eventos, generados: Object.keys(textos),
  };
  await writeFile(path.join(carpeta, "resumen.json"), JSON.stringify(resumen, null, 1));
  await writeFile(path.join(carpeta, "detalle.json"), JSON.stringify({ turnos: pedido.turnos, respuestas: c.respuestas, llamadas: m.llamadas, despues, textos }, null, 1));
} finally {
  await m.cerrar();
}
process.exit(0);
