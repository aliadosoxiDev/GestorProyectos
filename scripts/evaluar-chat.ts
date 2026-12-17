/**
 * Mide el chat de proyecto con preguntas de respuesta conocida:
 *
 *   pnpm eval:chat <casos.json> [--n 1] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json]
 *
 * `casos.json` trae el proyecto y las preguntas (formato en
 * `scripts/calificar-respuesta.ts` y ejemplo en `docs/operaciones/eval-chat.md`).
 * Cada pregunta abre una conversación nueva, con las mismas instrucciones,
 * herramientas y pasos que la app (`turnoChat`), sin guardar mensajes. Reporta
 * si la respuesta trae lo esperado, los segundos, los pasos, si llegó al tope,
 * las herramientas que usó y los tokens.
 *
 * Gasta dinero: cada corrida es un turno completo del chat. Abrir un documento
 * sin texto lo extrae y lo guarda, como en la app. `--salida` guarda las
 * respuestas y las llamadas para revisarlas a mano.
 *
 * Corre con `--conditions=react-server` porque el chat importa `server-only`.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { generateText, type UIMessage } from "ai";
import { obtenerContexto } from "../src/features/chat/data/obtener-contexto";
import { documentosCitados, HERRAMIENTAS_EXPEDIENTE } from "../src/features/chat/pasos";
import { ambitoProyecto, prepararExpediente, turnoChat } from "../src/features/chat/server/responder";
import { ESFUERZOS, type Esfuerzo } from "../src/lib/esfuerzos";
import { calificar, casosChat, type Calificacion } from "./calificar-respuesta";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    n: { type: "string", default: "1" },
    modelo: { type: "string" },
    esfuerzo: { type: "string" },
    solo: { type: "string", multiple: true, default: [] },
    salida: { type: "string" },
  },
});

const [archivo] = positionals;
const n = Number(values.n);
const esfuerzo = values.esfuerzo as Esfuerzo | undefined;
if (!archivo || !Number.isInteger(n) || n < 1 || (esfuerzo && !Object.values(ESFUERZOS).includes(esfuerzo))) {
  console.error("Uso: pnpm eval:chat <casos.json> [--n 1] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json]");
  process.exit(2);
}

type Llamada = { herramienta: string; entrada: unknown; caracteresResultado: number };

type Corrida = Calificacion & {
  pregunta: string;
  corrida: number;
  modelo: string;
  segundos: number;
  pasos: number;
  alTope: boolean;
  llamadas: Llamada[];
  tokens: { entrada: number; cacheLectura: number; salida: number };
  respuesta: string;
  /** Documentos del expediente que la respuesta cita sin haber consultado el expediente: en la app llevaría el aviso. */
  citasSinConsulta?: string[];
  error?: string;
};

const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const miles = (x: number) => Math.round(x).toLocaleString("es-CO");

async function main() {
  const casos = casosChat.parse(JSON.parse(await readFile(archivo, "utf8")));
  const preguntas = values.solo.length ? casos.preguntas.filter((p) => values.solo.includes(p.id)) : casos.preguntas;
  if (!preguntas.length) throw new Error(`Ninguna pregunta tiene id ${values.solo.join(", ")}`);

  const proyecto = await obtenerContexto(casos.proyectoId);
  if (!proyecto) throw new Error(`Proyecto ${casos.proyectoId} no existe en esta base de datos`);
  const expediente = await prepararExpediente(proyecto);
  const ambito = ambitoProyecto(proyecto, expediente);
  console.log(
    `${proyecto.nombre}\n${proyecto.documentos.length} documentos, ${expediente.expediente.buscables.length} con texto buscable, ` +
      `${expediente.expediente.sinTexto.length} sin texto${expediente.expediente.indexadas ? ", búsqueda en Postgres" : ", búsqueda en memoria"}. ${expediente.grande ? "Expediente grande: inventario y herramientas." : "Expediente completo en el contexto."}`,
  );

  const corridas: Corrida[] = [];
  for (const p of preguntas) {
    for (let i = 1; i <= n; i++) {
      const mensajes: UIMessage[] = [{ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: p.pregunta }] }];
      const turno = await turnoChat({ contexto: expediente.mensaje, ambito, mensajes, modelo: values.modelo, esfuerzo });
      const inicio = Date.now();
      let corrida: Corrida;
      try {
        const r = await generateText({ ...turno.opciones, tools: turno.herramientas });
        const respuesta = r.steps.map((s) => s.text).filter(Boolean).join("\n\n");
        const llamadas = r.steps.flatMap((s) =>
          s.toolCalls.map((c) => ({
            herramienta: c.toolName,
            entrada: c.input,
            caracteresResultado: JSON.stringify(s.toolResults.find((t) => t.toolCallId === c.toolCallId)?.output ?? "").length,
          })),
        );
        corrida = {
          ...calificar(respuesta, p),
          pregunta: p.id,
          corrida: i,
          modelo: turno.idModelo,
          segundos: Math.round((Date.now() - inicio) / 1000),
          pasos: r.steps.length,
          alTope: r.steps.length >= turno.pasos,
          llamadas,
          tokens: {
            entrada: r.totalUsage.inputTokens ?? 0,
            cacheLectura: r.totalUsage.inputTokenDetails?.cacheReadTokens ?? 0,
            salida: r.totalUsage.outputTokens ?? 0,
          },
          respuesta,
          citasSinConsulta: llamadas.some((l) => HERRAMIENTAS_EXPEDIENTE.has(l.herramienta))
            ? []
            : documentosCitados(respuesta, proyecto.documentos.map((d) => d.nombre)),
        };
      } catch (error) {
        corrida = {
          correcta: false, faltantes: [], sobrantes: [], pregunta: p.id, corrida: i, modelo: turno.idModelo,
          segundos: Math.round((Date.now() - inicio) / 1000), pasos: 0, alTope: false, llamadas: [],
          tokens: { entrada: 0, cacheLectura: 0, salida: 0 }, respuesta: "", error: String(error),
        };
      }
      corridas.push(corrida);
      imprimir(corrida);
    }
  }

  resumen(corridas);
  if (values.salida) {
    await writeFile(values.salida, JSON.stringify({ proyectoId: casos.proyectoId, corridas }, null, 2));
    console.log(`\nRespuestas y llamadas en ${values.salida}`);
  }
}

function imprimir(c: Corrida) {
  const estado = c.error ? "ERROR" : c.correcta ? "bien" : "MAL";
  const usos = Object.entries(contar(c.llamadas.map((l) => l.herramienta))).map(([h, k]) => `${h} ${k}`).join(", ");
  console.log(
    `\n[${estado}] ${c.pregunta} #${c.corrida}: ${c.segundos} s, ${c.pasos} pasos${c.alTope ? " (al tope)" : ""}, ` +
      `${miles(c.tokens.entrada)} tokens de entrada, ${miles(c.tokens.salida)} de salida`,
  );
  if (usos) console.log(`  Herramientas: ${usos}`);
  if (c.faltantes.length) console.log(`  Falta: ${c.faltantes.join(" | ")}`);
  if (c.sobrantes.length) console.log(`  Sobra: ${c.sobrantes.join(" | ")}`);
  if (c.citasSinConsulta?.length) console.log(`  Cita sin consultar el expediente: ${c.citasSinConsulta.join(" | ")}`);
  if (c.error) console.log(`  ${c.error}`);
}

function contar(xs: string[]) {
  return xs.reduce<Record<string, number>>((acc, x) => ({ ...acc, [x]: (acc[x] ?? 0) + 1 }), {});
}

function resumen(corridas: Corrida[]) {
  const bien = corridas.filter((c) => c.correcta).length;
  console.log(`\nTotal de ${corridas.length} corridas`);
  console.log(`  Correctas: ${bien} de ${corridas.length} (${Math.round((bien / corridas.length) * 100)} %)`);
  console.log(`  Segundos por corrida: ${promedio(corridas.map((c) => c.segundos)).toFixed(0)} (máximo ${Math.max(...corridas.map((c) => c.segundos))})`);
  console.log(`  Pasos por corrida: ${promedio(corridas.map((c) => c.pasos)).toFixed(1)}, al tope en ${corridas.filter((c) => c.alTope).length}`);
  console.log(`  Tokens de entrada por corrida: ${miles(promedio(corridas.map((c) => c.tokens.entrada)))}`);
  console.log(`  Citan documentos sin consultar el expediente: ${corridas.filter((c) => c.citasSinConsulta?.length).length}`);
  const usos = contar(corridas.flatMap((c) => c.llamadas.map((l) => l.herramienta)));
  console.log(`  Herramientas: ${Object.entries(usos).sort((a, b) => b[1] - a[1]).map(([h, k]) => `${h} ${k}`).join(", ") || "ninguna"}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
