/**
 * Mide a Hugo en los hilos del proyecto con preguntas de respuesta conocida:
 *
 *   pnpm eval:chat <casos.json> [--n 1] [--fase estructuracion|formulacion|ideacion] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json] [--archivos carpeta]
 *
 * `casos.json` trae el proyecto y las preguntas (formato en
 * `scripts/calificar-respuesta.ts` y ejemplo en `docs/operaciones/eval-chat.md`).
 * Cada pregunta abre un hilo nuevo (o sigue uno, si trae `previos`), con las mismas instrucciones, contexto,
 * herramientas y pasos que la app (`responderEnFase` con el agente del
 * proyecto, o `responderSobreIdea` sobre la última idea con perfil en
 * `--fase ideacion`), sin guardar mensajes. Reporta si la respuesta trae lo esperado,
 * los segundos, los pasos, si llegó al tope, las herramientas que usó y los
 * tokens.
 *
 * Una propuesta de alcance sí queda guardada, por confirmar: con preguntas que
 * pidan cambiar el alcance, úsalo en local.
 *
 * Lo demás no cambia el proyecto: lo que Hugo edita o deja listo se guarda con su
 * respuesta en la app, y aquí no se guarda. Gasta dinero: cada corrida es un
 * turno completo. Abrir un documento sin texto lo extrae y lo guarda, como en
 * la app. `--salida` guarda las respuestas y las llamadas para revisarlas a
 * mano, y `--archivos`, los Excel, PDF y Word que entregó.
 *
 * Corre con `--conditions=react-server` porque el agente importa `server-only`.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { obtenerContextoFase } from "../src/features/agentes/data/obtener-contexto-fase";
import { registroEdiciones } from "../src/features/agentes/domain/edicion";
import { FASES_AGENTE, type FaseAgente } from "../src/features/agentes/domain/fases";
import { contextoProyecto, herramientasProyecto, instruccionesProyecto } from "../src/features/agentes/server/agente-proyecto";
import { certificadosEnIdeacion } from "../src/features/agentes/server/agente-certificados";
import { listarCertificados } from "../src/features/certificados/data/listar-certificados";
import { obtenerProyectoCertificados } from "../src/features/certificados/data/obtener-proyecto-certificados";
import { registroAccion, responderEnFase } from "../src/features/agentes/server/conversar-fase";
import { criteriosParaProyecto } from "../src/features/criterios/server/contexto";
import { listarIdeaciones } from "../src/features/ideacion/data/listar-ideaciones";
import { obtenerContextoConversacionIdea } from "../src/features/ideacion/data/obtener-contexto-conversacion-idea";
import { responderSobreIdea } from "../src/features/agentes/server/conversar-idea";
import { documentosCitados, separarAvisoSinConsulta } from "../src/features/expediente/domain/citas-expediente";
import { carpetaGenerados } from "../src/features/conversaciones/documentos";
import { descargarDocumento } from "../src/lib/storage";
import { ESFUERZOS, type Esfuerzo } from "../src/lib/esfuerzos";
import { separarAvisoWeb } from "../src/features/agentes/domain/paginas-citadas";
import { calificar, casosChat, type Calificacion, type PreguntaChat } from "./calificar-respuesta";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    n: { type: "string", default: "1" },
    fase: { type: "string", default: "estructuracion" },
    modelo: { type: "string" },
    esfuerzo: { type: "string" },
    solo: { type: "string", multiple: true, default: [] },
    salida: { type: "string" },
    archivos: { type: "string" },
  },
});

const [archivo] = positionals;
const n = Number(values.n);
const esfuerzo = values.esfuerzo as Esfuerzo | undefined;
const fase = values.fase as FaseAgente | "ideacion";
if (
  !archivo ||
  !Number.isInteger(n) ||
  n < 1 ||
  !(fase === "ideacion" || FASES_AGENTE.includes(fase)) ||
  (esfuerzo && !Object.values(ESFUERZOS).includes(esfuerzo))
) {
  console.error("Uso: pnpm eval:chat <casos.json> [--n 1] [--fase estructuracion|formulacion|ideacion] [--modelo id] [--esfuerzo medium] [--solo id] [--salida reporte.json] [--archivos carpeta]");
  process.exit(2);
}

type MensajePrevio = PreguntaChat["previos"][number];

type Llamada = { herramienta: string; entrada: unknown; caracteresResultado: number; error?: string; detalle?: string };

/** Quien escribe las preguntas. Sin autor, `corregirCifras` no acepta una cifra que dijo el equipo. */
const AUTOR = "Equipo del eval";

/** El motivo con que se rechazó la llamada, si se rechazó, y el final de lo que leyó Hugo. Sin salida, la entrada no pasó el esquema y la herramienta no corrió. */
const errorDe = (salida: unknown) =>
  salida === undefined ? { error: "La entrada no pasó el esquema" } : salida && typeof salida === "object" && "error" in salida ? { error: String(salida.error), detalle: JSON.stringify(salida).slice(-4000) } : {};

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
  /** Los archivos que el equipo puede descargar de esta respuesta. */
  archivos?: string[];
  /** Documentos del expediente que la respuesta cita sin haber consultado el expediente: la respuesta lleva el aviso. */
  citasSinConsulta?: string[];
  /** Da cifras que solo recuerda de la memoria del proyecto: la respuesta lleva el aviso. */
  cifrasDeMemoria?: boolean;
  /** Cita páginas web que no abrió en el turno: la respuesta lleva el aviso. */
  paginasSinAbrir?: boolean;
  /** Lo que Hugo dejó cambiado en el proyecto, para revisarlo a mano: usar la herramienta no prueba que el cambio sea el pedido. */
  cambios?: string[];
  /** En Ideación: contestó, cambió la ficha o pidió rehacer la idea. */
  hecho?: PreguntaChat["debeHacer"];
  error?: string;
};

const promedio = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const miles = (x: number) => Math.round(x).toLocaleString("es-CO");

async function main() {
  const casos = casosChat.parse(JSON.parse(await readFile(archivo, "utf8")));
  const preguntas = values.solo.length ? casos.preguntas.filter((p) => values.solo.includes(p.id)) : casos.preguntas;
  if (!preguntas.length) throw new Error(`Ninguna pregunta tiene id ${values.solo.join(", ")}`);

  const responder = fase === "ideacion" ? await turnoDeIdeacion(casos.proyectoId) : await turnoDeFase(casos.proyectoId, fase);
  const { documentos } = responder;

  const corridas: Corrida[] = [];
  for (const p of preguntas) {
    for (let i = 1; i <= n; i++) {
      const inicio = Date.now();
      let corrida: Corrida;
      try {
        const salida = await responder.turno([...p.previos, { de: "equipo", texto: p.pregunta }], p);
        const { medicion } = salida;
        const { respuesta, conAviso, conAvisoMemoria } = separarAvisoSinConsulta(separarAvisoWeb(salida.texto).respuesta);
        corrida = {
          ...calificar(respuesta, p, salida.hecho, medicion.llamadas.map((l) => l.toolName)),
          hecho: salida.hecho,
          cambios: salida.cambios,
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
            ...errorDe(l.output),
          })),
          tokens: medicion.tokens,
          respuesta,
          archivos: await guardarArchivos(casos.proyectoId, `${p.id}-${i}`, salida.texto),
          citasSinConsulta: conAviso ? documentosCitados(salida.texto.slice(respuesta.length), documentos) : [],
          cifrasDeMemoria: conAvisoMemoria,
          paginasSinAbrir: separarAvisoWeb(salida.texto).conAvisoWeb,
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

/** Los archivos que enlaza la respuesta. Con `--archivos` los baja a una carpeta por corrida. */
async function guardarArchivos(proyectoId: string, corrida: string, texto: string) {
  const nombres = [...new Set([...texto.matchAll(/\/api\/documentos-hugo\/[^/)\s]+\/([^)\s]+)/g)].map((m) => m[1]))];
  if (!values.archivos || !nombres.length) return nombres;
  const carpeta = path.join(values.archivos, corrida);
  await mkdir(carpeta, { recursive: true });
  for (const n of nombres) await writeFile(path.join(carpeta, n.slice(37)), await descargarDocumento(`${carpetaGenerados(proyectoId)}/${n}`));
  return nombres;
}

/** Un turno en un hilo de Estructuración o Formulación, como en la app. */
async function turnoDeFase(proyectoId: string, fase: FaseAgente) {
  const contexto = await obtenerContextoFase(proyectoId);
  if (!contexto) throw new Error(`Proyecto ${proyectoId} no existe en esta base de datos`);
  const documentos = contexto.documentos.map((d) => d.nombre);
  const criterios = await criteriosParaProyecto(proyectoId);
  const { texto: textoContexto, respaldo } = await contextoProyecto({ fase, contexto, corregidos: [], cambiados: [] });
  console.log(`${contexto.proyecto.nombre}\n${documentos.length} documentos en el expediente. Hilo de ${fase}.`);
  return {
    documentos,
    turno: async (historial: MensajePrevio[]) => {
      // Cada corrida con sus registros: lo que Hugo deja listo o edita no pasa a la siguiente.
      const registro = registroAccion();
      const ediciones = registroEdiciones();
      const salida = await responderEnFase({
        hiloId: crypto.randomUUID(),
        fase,
        proyecto: contexto.proyecto,
        instrucciones: instruccionesProyecto(fase),
        contexto: criterios ? `${textoContexto}\n\n${criterios}` : textoContexto,
        herramientas: herramientasProyecto(contexto, registro, ediciones, AUTOR),
        accion: registro.actual,
        huboCambios: () => ediciones.todas().length > 0,
        historial,
        documentos,
        respaldo,
        expediente: contexto.documentos,
        eleccion: { modelo: values.modelo, esfuerzo },
      });
      const cambios = ediciones.todas().flatMap((e) => ("cambios" in e ? e.cambios : [e.tipo]));
      return { ...salida, hecho: undefined, cambios };
    },
  };
}

/**
 * Un turno en un hilo nuevo de Ideación sobre la última idea del proyecto que
 * tiene perfil, como en la app. Lo que Hugo cambia en la ficha no se guarda.
 */
async function turnoDeIdeacion(proyectoId: string) {
  const idea = (await listarIdeaciones(proyectoId)).findLast((i) => i.perfil);
  if (!idea) throw new Error(`El proyecto ${proyectoId} no tiene una idea con perfil en esta base de datos`);
  const base = await obtenerContextoConversacionIdea(idea.id, crypto.randomUUID());
  if (!base) throw new Error(`La ideación ${idea.id} no tiene perfil`);
  const { ideacion, proyecto, anteriores, documentos, expediente } = base;
  const [criterios, datos, certificados] = await Promise.all([criteriosParaProyecto(proyectoId), obtenerProyectoCertificados(proyectoId), listarCertificados(proyectoId)]);
  const paquete = { proyecto: { estado: proyecto.estado, modalidad: datos?.modalidad ?? null }, documentos: expediente, certificados };
  console.log(`${proyecto.nombre}\n${documentos.length} documentos en el expediente. Hilo de ideación sobre la idea ${ideacion.id} (${ideacion.estado}).`);
  return {
    documentos,
    turno: async (historial: MensajePrevio[], pregunta: PreguntaChat) => {
      const registro = registroAccion();
      const salida = await responderSobreIdea({
        hiloId: crypto.randomUUID(),
        proyecto,
        perfil: ideacion.perfil,
        editable: pregunta.enRevision || ideacion.estado === "esperando_revision",
        validacion: ideacion.validacion,
        perfilValidado: ideacion.perfilValidado,
        calculos: ideacion.calculos,
        investigacion: ideacion.investigacion,
        respuestas: ideacion.respuestas,
        documentos,
        expediente,
        historial,
        anteriores,
        criterios,
        propuestas: { ideacionId: ideacion.id, registro, certificados: certificadosEnIdeacion(paquete, registro) },
        eleccion: { modelo: values.modelo, esfuerzo },
      });
      const hecho =
        salida.accion?.tipo === "aprobar_idea" ? ("aprobar" as const) : salida.accion?.tipo === "idear" ? ("ajuste" as const) : salida.ficha?.cambios.length ? ("edicion" as const) : ("respuesta" as const);
      return { ...salida, hecho, cambios: salida.ficha?.cambios.map((c) => JSON.stringify(c)) };
    },
  };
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
  console.log(`  Dan cifras que solo están en la memoria: ${corridas.filter((c) => c.cifrasDeMemoria).length}`);
  console.log(`  Citan páginas web sin abrirlas: ${corridas.filter((c) => c.paginasSinAbrir).length}`);
  const rechazos = contar(corridas.flatMap((c) => c.llamadas.filter((l) => l.error).map((l) => l.herramienta)));
  console.log(`  Llamadas rechazadas: ${Object.entries(rechazos).map(([h, k]) => `${h} ${k}`).join(", ") || "ninguna"}`);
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
