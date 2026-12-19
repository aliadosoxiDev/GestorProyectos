import "server-only";
import { documentosDelTurno, MAX_SALIDA_CON_DOCUMENTOS, REGLAS_DOCUMENTOS } from "@/features/conversaciones/server/generar-documento";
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
import { CACHE, opcionesAnthropic } from "@/lib/ai/models";
import { errorDeContexto } from "@/lib/ai/partes-documento";
import { avisarRespuestaCortada, conAvisoRespuestaCortada, MENSAJE_FALLIDO, sinLlamadasEscritas } from "../pasos";
import { guardarMensaje } from "../data/guardar-mensaje";
import { herramientasCartera, INSTRUCCIONES_CARTERA } from "./cartera";
import { modeloChat } from "./modelo-chat";
import { pasoFinal } from "./paso-final";
import type { Esfuerzo } from "@/lib/esfuerzos";

/** Mensajes previos que se le pasan al modelo: bastan para seguir el hilo sin inflar el contexto. */
export const MAX_HISTORIAL = 20;

/**
 * Pasos por turno: cada lectura o búsqueda en la biblioteca es uno. Seis dejan
 * buscar, leer dos o tres tramos y responder.
 */
export const MAX_PASOS = 6;

/**
 * Las respuestas anteriores van solo con su texto. Lo que leyó de la
 * biblioteca en turnos pasados (hasta 30.000 caracteres por lectura) inflaría
 * cada turno siguiente. Si lo necesita otra vez, lo vuelve a leer.
 */
export function soloTexto(m: UIMessage): UIMessage {
  if (m.role !== "assistant") return m;
  return { ...m, parts: m.parts.filter((p) => p.type === "text") };
}

/** Lo que llega a un turno del chat de cartera: el contexto, el historial y la elección de la barra. */
export type EntradaTurno = {
  /** Primer mensaje: lo que devuelve `prepararCartera`. */
  contexto: ModelMessage;
  /** Historial guardado, terminando en la pregunta nueva. */
  mensajes: UIMessage[];
  /** Id del modelo elegido en la barra. Si no es válido, se usa el de por defecto. */
  modelo?: string;
  /** Cuánto razona el modelo antes de responder. Si el modelo no lo distingue, se usa su nivel por defecto. */
  esfuerzo?: Esfuerzo;
};

const FUNCION = "chat-cartera";

/** Lo que se le manda al modelo en un turno, sin `generarDocumento` (sube archivos a Storage). */
export async function turnoChat({ contexto, mensajes, modelo: modeloElegido, esfuerzo: esfuerzoElegido }: EntradaTurno) {
  const { id: idModelo, modelo, esfuerzo } = await modeloChat(modeloElegido, esfuerzoElegido);
  const instrucciones = `${INSTRUCCIONES_CARTERA}\n\n${REGLAS_DOCUMENTOS}`;
  const historial = await convertToModelMessages(mensajes.slice(-MAX_HISTORIAL).map(soloTexto));
  // Segundo punto de caché: la conversación hasta aquí, para el turno siguiente.
  const ultimo = historial.at(-1);
  if (ultimo) ultimo.providerOptions = CACHE;
  return {
    idModelo,
    herramientas: herramientasCartera(),
    opciones: {
      model: modelo,
      instructions: instrucciones,
      messages: [contexto, ...historial],
      stopWhen: isStepCount(MAX_PASOS),
      // El último paso va sin herramientas: si el modelo se gastó los demás
      // consultando, igual responde con lo que leyó en vez de terminar sin
      // texto (lo que en pantalla parecía un chat bloqueado).
      prepareStep: ({ stepNumber, messages }: { stepNumber: number; messages: ModelMessage[] }) =>
        stepNumber === MAX_PASOS - 1 ? pasoFinal(instrucciones, messages) : {},
      maxOutputTokens: MAX_SALIDA_CON_DOCUMENTOS[esfuerzo],
      // `reasoning` llega a DeepInfra y al worker local como `reasoning_effort`.
      // En Claude manda el `effort` de providerOptions, que tiene el mismo valor.
      reasoning: esfuerzo,
      providerOptions: opcionesAnthropic({ effort: esfuerzo }),
      telemetry: { functionId: FUNCION },
    },
  };
}

/**
 * Responde la pregunta en vivo y guarda la respuesta al terminar, aunque la
 * persona cierre la pantalla antes. `terminado` se resuelve cuando la
 * respuesta quedó guardada: la ruta lo espera con `after()`.
 */
export async function responder({
  conversacionId,
  usuarioId,
  ...entrada
}: EntradaTurno & { conversacionId: string; usuarioId: string }) {
  const { mensajes } = entrada;
  const { idModelo, herramientas, opciones } = await turnoChat(entrada);
  const documentos = documentosDelTurno({ usuarioId });

  const result = propagateAttributes(
    { traceName: FUNCION, sessionId: conversacionId, userId: usuarioId, tags: ["chat"] },
    () => streamText({ ...opciones, tools: { ...herramientas, generarDocumento: documentos.generarDocumento } }),
  );

  // Si el contexto no cabe en la ventana del modelo, el proveedor lo dice ya
  // con el stream abierto (la ruta respondió 200). Se muestra y se guarda un
  // mensaje que explica qué hacer, en vez del genérico.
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
      console.error(`${FUNCION}:`, error);
      mensajeError = errorDeContexto(error, "el chat")?.message ?? MENSAJE_FALLIDO;
      return mensajeError;
    },
    onEnd: async ({ responseMessage }) => {
      try {
        const tieneTexto = responseMessage.parts.some((p) => p.type === "text" && sinLlamadasEscritas(p.text));
        const cortada = (await Promise.resolve(result.finishReason).catch(() => null)) === "length";
        const conTexto: UIMessage =
          tieneTexto || documentos.hayDescargas()
            ? responseMessage
            : { id: responseMessage.id, role: "assistant", parts: cortada ? [] : [{ type: "text", text: mensajeError }] };
        const mensaje = cortada ? conAvisoRespuestaCortada(conTexto) : conTexto;
        const uso = await Promise.resolve(result.totalUsage).catch(() => null);
        await guardarMensaje(conversacionId, mensaje, {
          modelo: idModelo,
          entrada: uso?.inputTokens ?? 0,
          salida: uso?.outputTokens ?? 0,
          cacheLectura: uso?.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: uso?.inputTokenDetails?.cacheWriteTokens ?? 0,
        });
      } catch (error) {
        console.error(`${FUNCION}: no se pudo guardar la respuesta:`, error);
      } finally {
        marcarTerminado();
      }
    },
  });

  return {
    // Una copia del stream se consume en el servidor: si el navegador se va,
    // la respuesta igual termina y se guarda.
    respuesta: createUIMessageStreamResponse({
      stream: stream.pipeThrough(avisarRespuestaCortada()),
      consumeSseStream: consumeStream,
    }),
    terminado,
  };
}
