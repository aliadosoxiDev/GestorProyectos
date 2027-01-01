/**
 * Pide cosas a Claude como las pediría el equipo y comprueba en la base qué
 * hizo. Ver docs/operaciones/probar-conector-con-un-modelo.md.
 *
 *   pnpm mcp:probar <carpeta> <pedido:modelo> [...]
 *
 * Gasta cupo de la cuenta de Claude con que esté abierta la sesión de este equipo.
 * Al pasar de TOPE_DE_CUPO no empieza más corridas, para no dejar sin cupo a quien la usa.
 */
import { type ChildProcess, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const A_LA_VEZ = 3;
const LIMITE_MS = 20 * 60_000;
const TOPE_DE_CUPO = 0.6;
let cupo = 0;
const abiertos = new Set<ChildProcess>();
const cortar = () => { cupo = 1; for (const p of abiertos) p.kill("SIGTERM"); };
process.once("SIGINT", cortar).once("SIGTERM", cortar);

const [salida, ...corridas] = process.argv.slice(2);
if (!salida || corridas.length === 0) {
  console.error("Uso: pnpm mcp:probar <carpeta> <pedido:modelo> [...]");
  process.exit(1);
}

async function correr(corrida: string, i: number) {
  const [pedido, modelo] = corrida.split(":");
  const carpeta = path.resolve(salida, `${String(i + 1).padStart(2, "0")}-${pedido}-${modelo}`);
  await mkdir(carpeta, { recursive: true });
  const registro = createWriteStream(path.join(carpeta, "servidor.log"));
  const proceso = spawn(process.execPath, [path.join(import.meta.dirname, "uno.mts"), pedido, modelo, carpeta], { stdio: ["ignore", "pipe", "pipe"], timeout: LIMITE_MS });
  abiertos.add(proceso);
  proceso.stdout.pipe(registro);
  proceso.stderr.pipe(registro);
  const codigo = await new Promise((listo) => proceso.on("close", listo));
  abiertos.delete(proceso);
  if (codigo !== 0) {
    if ((await readFile(path.join(carpeta, "servidor.log"), "utf8")).includes("SIN_CUPO")) cupo = 1;
    return console.log(`– ${corrida}: no terminó y no cuenta (ver ${carpeta}/servidor.log)`);
  }
  const r = JSON.parse(await readFile(path.join(carpeta, "resumen.json"), "utf8"));
  cupo = Math.max(cupo, ...Object.values<number>(r.ventana));
  console.log(
    `${r.bien ? "✓" : "✗"} ${corrida}: ${r.llamadas} llamadas, ${r.rechazos.length} rechazos, ${r.segundos} s, ${r.leidos} caracteres leídos, US$ ${r.uso.costoUsd.toFixed(2)}` +
      r.revision.filter((x: { bien: boolean }) => !x.bien).map((x: { punto: string; hallado?: unknown }) => `\n    falló: ${x.punto}. Hallado: ${(JSON.stringify(x.hallado) ?? "nada").slice(0, 400)}`).join(""),
  );
}

const cola = corridas.map((c, i) => () => correr(c, i));
await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
  while (cola.length > 0 && cupo < TOPE_DE_CUPO) await cola.shift()!();
}));
if (cola.length > 0) console.log(`Faltaron ${cola.length} corridas: la cuenta va en ${Math.round(cupo * 100)} % del cupo. Son ${corridas.slice(-cola.length).join(" ")}`);
console.log(`Cupo al terminar: ${Math.round(cupo * 100)} %`);
