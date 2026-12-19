/**
 * Mide a Hugo en los hilos del proyecto con preguntas de respuesta conocida:
 *
 *   pnpm eval:chat <casos.json> [--n 1] [--fase estructuracion] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json]
 *
 * `casos.json` trae el proyecto y las preguntas (formato en
 * `scripts/calificar-respuesta.ts` y ejemplo en `docs/operaciones/eval-chat.md`).
 * Cada pregunta abre un hilo nuevo, con las mismas instrucciones, contexto,
 * herramientas y pasos que la app (`responderEnFase` con el agente del
 * proyecto), sin guardar mensajes. Reporta si la respuesta trae lo esperado,
 * los segundos, los pasos, si llegó al tope, las herramientas que usó y los
 * tokens.
 *
 * No cambia el proyecto: lo que Hugo edita o deja listo se guarda con su
 * respuesta en la app, y aquí no se guarda. Gasta dinero: cada corrida es un
 * turno completo. Abrir un documento sin texto lo extrae y lo guarda, como en
 * la app. `--salida` guarda las respuestas y las llamadas para revisarlas a
 * mano.
 *
 * Corre con `--conditions=react-server` porque el agente importa `server-only`.
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { obtenerContextoFase } from "../src/features/agentes/data/obtener-contexto-fase";
import { registroEdiciones } from "../src/features/agentes/domain/edicion";
import { FASES_AGENTE, type FaseAgente } from "../src/features/agentes/domain/fases";
import { contextoProyecto, herramientasProyecto, instruccionesProyecto } from "../src/features/agentes/server/agente-proyecto";
import { registroAccion, responderEnFase } from "../src/features/agentes/server/conversar-fase";
import { criteriosParaProyecto } from "../src/features/criterios/server/contexto";
import { AVISO_SIN_CONSULTA, documentosCitados } from "../src/features/proyectos/domain/citas-expediente";
import { ESFUERZOS, type Esfuerzo } from "../src/lib/esfuerzos";
import { calificar, casosChat, type Calificacion } from "./calificar-respuesta";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    n: { type: "string", default: "1" },
    fase: { type: "string", default: "estructuracion" },
    modelo: { type: "string" },
    esfuerzo: { type: "string" },
    solo: { type: "string", multiple: true, default: [] },
    salida: { type: "string" },
  },
});

const [archivo] = positionals;
const n = Number(values.n);
const esfuerzo = values.esfuerzo as Esfuerzo | undefined;
const fase = values.fase as FaseAgente;
if (
  !archivo ||
  !Number.isInteger(n) ||
  n < 1 ||
  !FASES_AGENTE.includes(fase) ||
  (esfuerzo && !Object.values(ESFUERZOS).includes(esfuerzo))
) {
  console.error("Uso: pnpm eval:chat <casos.json> [--n 1] [--fase estructuracion|formulacion] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json]");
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
  /** Documentos del expediente que la respuesta cita sin haber consultado el expediente: la respuesta lleva el aviso. */
  citasSinConsulta?: string[];
  error?: string;
};

const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const miles = (x: number) => Math.round(x).toLocaleString("es-CO");

async function main() {
  const casos = casosChat.parse(JSON.parse(await readFile(archivo, "utf8")));
  const preguntas = values.solo.length ? casos.preguntas.filter((p) => values.solo.includes(p.id)) : casos.preguntas;
  if (!preguntas.length) throw new Error(`Ninguna pregunta tiene id ${values.solo.join(", ")}`);

  const contexto = await obtenerContextoFase(casos.proyectoId);
  if (!contexto) throw new Error(`Proyecto ${casos.proyectoId} no existe en esta base de datos`);
  const documentos = contexto.documentos.map((d) => d.nombre);
  const criterios = await criteriosParaProyecto(casos.proyectoId);
  const textoContexto = await contextoProyecto({ fase, contexto, corregidos: [], cambiados: [] });
  console.log(`${contexto.proyecto.nombre}\n${documentos.length} documentos en el expediente. Hilo de ${fase}.`);

  const corridas: Corrida[] = [];
  for (const p of preguntas) {
    for (let i = 1; i <= n; i++) {
      // Cada corrida con sus registros: lo que Hugo deja listo o edita no pasa a la siguiente.
      const registro = registroAccion();
      const inicio = Date.now();
      let corrida: Corrida;
      try {
        const salida = await responderEnFase({
          hiloId: crypto.randomUUID(),
          fase,
          proyecto: contexto.proyecto,
          instrucciones: instruccionesProyecto(fase),
          contexto: criterios ? `${textoContexto}\n\n${criterios}` : textoContexto,
          herramientas: herramientasProyecto(contexto, registro, registroEdiciones(), null),
          accion: registro.actual,
          historial: [{ de: "equipo", texto: p.pregunta }],
          documentos,
          eleccion: { modelo: values.modelo, esfuerzo },
        });
        const { medicion } = salida;
        const respuesta = salida.texto.replace(`\n\n${AVISO_SIN_CONSULTA}`, "");
        corrida = {
          ...calificar(respuesta, p),
          pregunta: p.id,
          corrida: i,
          modelo: medicion.modelo,
          segundos: Math.round((Date.now() - inicio) / 1000),
          pasos: medicion.pasos,
          alTope: medicion.alTope,
          llamadas: medicion.llamadas.map((l) => ({
            herramienta: l.toolName,
            entrada: l.input,
            caracteresResultado: JSON.stringify(l.output ?? "").length,
          })),
          tokens: medicion.tokens,
          respuesta,
          citasSinConsulta: salida.texto.includes(AVISO_SIN_CONSULTA) ? documentosCitados(respuesta, documentos) : [],
        };
      } catch (error) {
        corrida = {
          correcta: false, faltantes: [], sobrantes: [], pregunta: p.id, corrida: i, modelo: values.modelo ?? "",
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
    await writeFile(values.salida, JSON.stringify({ proyectoId: casos.proyectoId, fase, corridas }, null, 2));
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
