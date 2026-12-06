import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type ModelMessage,
  type UIMessage,
} from "ai";
import { CACHE, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { errorDeContexto, partesDeExpediente } from "@/lib/ai/partes-documento";
import { lineasIdentidad } from "@/features/proyectos/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";
import { nombreTipologia } from "@/features/proyectos/tipologias";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { catalogoDe } from "@/features/proyectos/clasificacion";
import { estadoConEtapa } from "@/features/proyectos/estados";
import { textoOrigen } from "@/features/proyectos/origenes";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { entradasExpediente } from "@/features/proyectos/server/textos-expediente";
import type { Modalidad } from "@/db/schema";
import type { ContextoProyecto } from "../data/obtener-contexto";
import { MENSAJE_FALLIDO, sinLlamadasEscritas } from "../pasos";
import type { Esfuerzo } from "../schemas";
import { guardarMensaje } from "../data/guardar-mensaje";
import { descargarConCache } from "./descargas";
import { herramientasCartera, INSTRUCCIONES_CARTERA } from "./cartera";
import { herramientasReferencia, REGLAS_FUERA_DE_LA_BIBLIOTECA } from "./herramientas-referencia";
import { modeloChat } from "./modelos-chat";
import { pasoFinal } from "./paso-final";

/** Mensajes previos que se le pasan al modelo: bastan para seguir el hilo sin inflar el contexto. */
export const MAX_HISTORIAL = 20;

/**
 * Pasos por turno: cada lectura o búsqueda en la biblioteca es uno. Seis dejan
 * buscar, leer dos o tres tramos y responder.
 */
export const MAX_PASOS = 6;

const INSTRUCCIONES = `Eres Hugo, el asistente de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA) y el mecanismo de Obras por Impuestos.

Respondes preguntas del equipo sobre el expediente de UN proyecto. El expediente completo va al inicio de la conversación.

Cómo responder:
- Para los datos del proyecto, básate solo en los documentos del expediente. No inventes cifras, fechas, nombres ni datos de la entidad.
- Cita el documento de donde sale cada dato con su nombre exacto entre corchetes, por ejemplo [Certificado CDP 2026.pdf], y la página si la sabes.
- Antes de decir que algo no está, revisa todos los documentos. Si de verdad no aparece, dilo claramente ("no aparece en el expediente") y, si aplica, qué documento debería traerlo.
- Si un documento está marcado como no legible, dilo cuando la pregunta dependa de él.
- Si los documentos se contradicen, muestra ambas versiones con su cita.
- Sé directo: responde primero y luego da el detalle. Usa listas o tablas cuando ayuden.

Biblioteca de referencia:
- Después del expediente va el índice de la biblioteca de Aliados Oxi: normativa (Anexo 1 de requisitos por línea de inversión, el Manual Operativo de la modalidad del proyecto, en reconstrucción también el Decreto de OXI-R, y el instructivo de la PIIP), listas de verificación, plantillas (cartas de presentación y modelos de costos por opción y fase), modelos de certificados, ejemplos diligenciados y los conceptos y notas que el equipo sube (por ejemplo, conceptos del tributarista). Solo ves el índice: el texto se lee con las herramientas.
- Cuando la pregunta sea qué exige la norma, qué debe traer un soporte o cómo se diligencia un formato, consulta la biblioteca antes de responder. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral completo. Para requisitos sectoriales empieza por la sección del Anexo 1 marcada como línea del proyecto.
- Cita la norma con su documento y página, por ejemplo (Anexo 1, línea de educación pública, pág. 52).
- La biblioteca no es parte del expediente: nunca digas que un soporte está entregado porque aparece en una plantilla o un ejemplo.

${REGLAS_FUERA_DE_LA_BIBLIOTECA}

Escribe en español de Colombia.`;

function descripcionProyecto(p: ContextoProyecto): string {
  return [
    ...lineasIdentidad(p),
    ...(p.modalidad && p.opcion && p.fase
      ? [
          `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}`,
          `Opción de vinculación: ${OPCIONES_VINCULACION[p.opcion].nombre}`,
          `Fase de presentación: ${FASES_PROYECTO[p.fase].nombre}`,
        ]
      : ["Clasificación normativa: aún sin definir. Se elige al pasar a estructuración."]),
    p.lineaInversion && `Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}`,
    p.tipoIntervencion && `Tipo de intervención: ${TIPOS_INTERVENCION[p.tipoIntervencion].nombre}`,
    nombreTipologia(p.tipologia) && `Tipología del Anexo 1: ${nombreTipologia(p.tipologia)}`,
    textoOrigen(p.origen, p.formuladoPor) && `Origen: ${textoOrigen(p.origen, p.formuladoPor)}`,
    `Estado: ${estadoConEtapa(p.estado)}`,
    p.descripcion && `${p.estado === "ideacion" ? "Necesidad o problema que atiende" : "Descripción"}: ${p.descripcion}`,
    `Documentos en el expediente: ${p.documentos.length}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Arma el expediente como primer mensaje con el texto guardado de cada
 * documento (solo descarga los PDF e imágenes que van como archivo) y, al
 * final, el índice de la biblioteca. Lanza `ExpedienteDemasiadoGrandeError` si
 * no cabe: la ruta lo llama antes de guardar la pregunta para no dejarla sin
 * respuesta.
 *
 * El índice va después del expediente, cada uno con su punto de caché: el
 * índice cambia cuando alguien sube, edita o retira un archivo de la
 * biblioteca, y si fuera antes invalidaría el expediente de todas las
 * conversaciones de proyecto, que es lo más caro del prompt.
 */
export async function prepararExpediente(proyecto: ContextoProyecto): Promise<ModelMessage> {
  const [documentos, indice] = await Promise.all([
    entradasExpediente(proyecto.documentos, descargarConCache),
    obtenerIndice(),
  ]);
  const partes = [
    { type: "text" as const, text: descripcionProyecto(proyecto) },
    { type: "text" as const, text: "=== EXPEDIENTE DEL PROYECTO ===" },
    ...(await partesDeExpediente(documentos, await presupuestoExpediente(), "el chat")).partes,
  ];
  if (partes.length === 2) {
    partes.push({ type: "text", text: "[El expediente todavía no tiene documentos.]" });
  }
  // Mismos documentos en cada turno: desde la segunda pregunta se releen del
  // caché a una fracción del costo.
  partes.at(-1)!.providerOptions = CACHE;
  partes.push({
    type: "text",
    text: indiceParaPrompt(indice, {
      uso: "chat",
      modalidad: proyecto.modalidad,
      catalogo: catalogoDe(proyecto),
      linea: proyecto.lineaInversion,
    }),
    providerOptions: CACHE,
  });

  return { role: "user", content: partes };
}

/**
 * Las respuestas anteriores van solo con su texto. Lo que leyó de la
 * biblioteca en turnos pasados (hasta 30.000 caracteres por lectura) inflaría
 * cada turno siguiente. Si lo necesita otra vez, lo vuelve a leer.
 */
export function soloTexto(m: UIMessage): UIMessage {
  if (m.role !== "assistant") return m;
  return { ...m, parts: m.parts.filter((p) => p.type === "text") };
}

/** De qué es el chat: un proyecto (con su modalidad) o la cartera completa. */
export type AmbitoChat = { tipo: "proyecto"; modalidad: Modalidad | null } | { tipo: "cartera" };

/** Instrucciones, herramientas y nombre de la traza según el ámbito. */
function configuracion(ambito: AmbitoChat) {
  return ambito.tipo === "proyecto"
    ? { funcion: "chat-proyecto", instrucciones: INSTRUCCIONES, herramientas: herramientasReferencia({ modalidad: ambito.modalidad }) }
    : { funcion: "chat-cartera", instrucciones: INSTRUCCIONES_CARTERA, herramientas: herramientasCartera() };
}

/**
 * Responde la pregunta en vivo y guarda la respuesta al terminar, aunque la
 * persona cierre la pantalla antes. `terminado` se resuelve cuando la
 * respuesta quedó guardada: la ruta lo espera con `after()`.
 */
export async function responder({
  contexto,
  ambito,
  conversacionId,
  usuarioId,
  mensajes,
  modelo: modeloElegido,
  esfuerzo: esfuerzoElegido,
}: {
  /** Primer mensaje: lo que devuelve `prepararExpediente` o `prepararCartera`. */
  contexto: ModelMessage;
  /** Decide instrucciones y herramientas. En un proyecto, su modalidad decide qué normativa puede leer el chat. */
  ambito: AmbitoChat;
  conversacionId: string;
  usuarioId: string;
  /** Historial guardado, terminando en la pregunta nueva. */
  mensajes: UIMessage[];
  /** Id del modelo elegido en la barra. Si no es válido, se usa el de por defecto. */
  modelo?: string;
  /** Cuánto razona el modelo antes de responder. Si el modelo no lo distingue, se usa su nivel por defecto. */
  esfuerzo?: Esfuerzo;
}) {
  const { id: idModelo, modelo, esfuerzo } = await modeloChat(modeloElegido, esfuerzoElegido);
  const { funcion, instrucciones, herramientas } = configuracion(ambito);
  const historial = await convertToModelMessages(mensajes.slice(-MAX_HISTORIAL).map(soloTexto));
  // Segundo punto de caché: la conversación hasta aquí, para el turno siguiente.
  const ultimo = historial.at(-1);
  if (ultimo) ultimo.providerOptions = CACHE;

  const result = propagateAttributes(
    { traceName: funcion, sessionId: conversacionId, userId: usuarioId, tags: ["chat"] },
    () =>
      streamText({
        model: modelo,
        instructions: instrucciones,
        messages: [contexto, ...historial],
        tools: herramientas,
        stopWhen: isStepCount(MAX_PASOS),
        // El último paso va sin herramientas: si el modelo se gastó los demás
        // buscando en la biblioteca, igual responde con lo que leyó en vez de
        // terminar sin texto (lo que en pantalla parecía un chat bloqueado).
        prepareStep: ({ stepNumber, messages }) =>
          stepNumber === MAX_PASOS - 1 ? pasoFinal(instrucciones, messages) : {},
        maxOutputTokens: 8_000,
        // `reasoning` llega al worker local como `reasoning_effort`. En Claude
        // manda el `effort` de providerOptions, que tiene el mismo valor.
        reasoning: esfuerzo,
        providerOptions: opcionesAnthropic({ effort: esfuerzo }),
        telemetry: { functionId: funcion },
      }),
  );

  // Si el expediente no cabe en la ventana de contexto, el proveedor lo dice
  // ya con el stream abierto (la ruta respondió 200). Se muestra y se guarda
  // un mensaje que explica qué hacer, en vez del genérico.
  let mensajeError = MENSAJE_FALLIDO;

  let marcarTerminado: () => void = () => {};
  const terminado = new Promise<void>((resolve) => {
    marcarTerminado = resolve;
  });

  const stream = toUIMessageStream({
    stream: result.stream,
    originalMessages: mensajes,
    generateMessageId: () => crypto.randomUUID(),
    // El razonamiento no se muestra ni se guarda: su firma queda atada al
    // prompt exacto y reenviarlo en turnos siguientes hace fallar la llamada.
    sendReasoning: false,
    onError: (error) => {
      console.error(`${funcion}:`, error);
      mensajeError = errorDeContexto(error, "el chat")?.message ?? MENSAJE_FALLIDO;
      return mensajeError;
    },
    onEnd: async ({ responseMessage }) => {
      try {
        const tieneTexto = responseMessage.parts.some((p) => p.type === "text" && sinLlamadasEscritas(p.text));
        const mensaje: UIMessage = tieneTexto
          ? responseMessage
          : { id: responseMessage.id, role: "assistant", parts: [{ type: "text", text: mensajeError }] };
        const uso = await Promise.resolve(result.totalUsage).catch(() => null);
        await guardarMensaje(conversacionId, mensaje, {
          modelo: idModelo,
          entrada: uso?.inputTokens ?? 0,
          salida: uso?.outputTokens ?? 0,
          cacheLectura: uso?.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: uso?.inputTokenDetails?.cacheWriteTokens ?? 0,
        });
      } catch (error) {
        console.error(`${funcion}: no se pudo guardar la respuesta:`, error);
      } finally {
        marcarTerminado();
      }
    },
  });

  return {
    // Una copia del stream se consume en el servidor: si el navegador se va,
    // la respuesta igual termina y se guarda.
    respuesta: createUIMessageStreamResponse({ stream, consumeSseStream: consumeStream }),
    terminado,
  };
}
