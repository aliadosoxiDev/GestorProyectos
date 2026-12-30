import "server-only";
import { REGLA_LATEX } from "@/features/conversaciones/server/generar-latex";
import { documentosDelTurno, MAX_SALIDA_CON_DOCUMENTOS, REGLAS_DOCUMENTOS } from "@/features/conversaciones/server/generar-documento";
import { despertarCompilador } from "@/lib/documentos/compilador-latex";
import { propagateAttributes } from "@langfuse/tracing";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type ModelMessage,
  type UIMessage,
} from "ai";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { controlarHerramientas } from "@/lib/ai/control-herramientas";
import { herramientaCompararPrecios } from "@/lib/ai/herramientas/comparar-precios";
import { busquedaWeb, CACHE, opcionesAnthropic } from "@/lib/ai/models";
import { errorDeContexto } from "@/lib/ai/partes-documento";
import { esSinSaldo, mensajeSinSaldo } from "@/lib/ai/sin-saldo";
import { hayCorreoAlertas } from "@/lib/correo-alertas";
import { avisarRespuestaCortada, conAvisoRespuestaCortada, MENSAJE_FALLIDO, sinLlamadasEscritas } from "../pasos";
import { guardarMensaje } from "../data/guardar-mensaje";
import { respuestaDetenida } from "../data/respuesta-detenida";
import { herramientasCartera, INSTRUCCIONES_CARTERA } from "./cartera";
import { REGLAS_CARTERA_DOCUMENTOS, reglasCuentasEInternet } from "./reglas-herramientas";
import { modeloChat } from "./modelo-chat";
import { pasoFinal } from "./paso-final";
import { sinEnlacesDocumento } from "@/features/conversaciones/documentos";
import { textoDe } from "../texto-mensaje";
import type { Esfuerzo } from "@/lib/esfuerzos";

/** Mensajes previos que se le pasan al modelo: bastan para seguir el hilo sin inflar el contexto. */
export const MAX_HISTORIAL = 20;

/** Pasos por turno: cada lectura, búsqueda o cuenta es uno. Una pregunta con internet busca, abre dos o tres páginas y calcula. */
export const MAX_PASOS = 12;

/** Pasos de más cuando arma un diseño: escribe, compila, mira y corrige varias veces. */
const PASOS_DE_DISENO = 10;

/** Búsquedas en internet por turno: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 4;

/** Los últimos mensajes de la persona con que se revisa un diseño: el pedido suele venir en varios. */
const MENSAJES_DEL_PEDIDO = 3;

/** La ruta se corta a los 300 segundos y la respuesta se perdería: desde aquí contesta con lo que tenga. */
const HASTA_CONSULTAR_MS = 230_000;

/**
 * Las respuestas anteriores van solo con su texto, sin enlaces de descarga:
 * al verlos, el modelo escribía uno inventado y decía que ya había hecho el
 * cambio. Los archivos van aparte, en `notaArchivos`. Lo que leyó de la
 * biblioteca en turnos pasados (hasta 30.000 caracteres por lectura) inflaría
 * cada turno siguiente. Si lo necesita otra vez, lo vuelve a leer.
 */
export function soloTexto(m: UIMessage): UIMessage {
  if (m.role !== "assistant") return m;
  const text = m.parts.flatMap((p) => (p.type === "text" ? [sinEnlacesDocumento(p.text)] : [])).filter(Boolean).join("\n\n");
  return { ...m, parts: text ? [{ type: "text", text }] : [] };
}

/** Los archivos que Hugo entregó en el chat, para que cambie el que le pidan. Va después de la pregunta. */
export function notaArchivos(mensajes: readonly UIMessage[]): string | null {
  const archivos = mensajes
    .filter((m) => m.role === "assistant")
    .flatMap((m) => [...textoDe(m).matchAll(/\/api\/documentos-hugo\/personal\/([^)\s]+)\)/g)].map((e) => e[1]));
  if (!archivos.length) return null;
  return `[Nota del sistema, no la escribió la persona ni se menciona en la respuesta]
Archivos que entregaste en este chat, del más viejo al más nuevo:
${[...new Set(archivos)].map((a) => `- ${a}`).join("\n")}
Si piden un cambio en uno, no está hecho hasta que en este turno llames a la herramienta que lo cambia (editarLatex, editarDocumento o generarExcel, y antes leerDocumentoGenerado si necesitas ver su contenido) y salga bien. No digas que quedó sin haberlo hecho ni escribas enlaces: la descarga la pone la aplicación.`;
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

/** Cada cuánto el turno mira si la persona detuvo la respuesta. */
const INTERVALO_DETENER_MS = 2000;

/** Corta el turno cuando la persona detiene la respuesta. Si una consulta falla, el turno sigue. */
function vigilarDetencion(preguntaId: string) {
  const corte = new AbortController();
  const reloj = setInterval(() => {
    respuestaDetenida(preguntaId)
      .then((detenida) => {
        if (detenida) corte.abort();
      })
      .catch((err) => console.warn(`${FUNCION}: no se pudo revisar si detuvieron la respuesta:`, err));
  }, INTERVALO_DETENER_MS);
  return { signal: corte.signal, parar: () => clearInterval(reloj) };
}

/** Lo que se le manda al modelo en un turno, sin las herramientas de documentos (suben archivos a Storage). */
export async function turnoChat(
  { contexto, mensajes, modelo: modeloElegido, esfuerzo: esfuerzoElegido }: EntradaTurno,
  /** Si se está armando un diseño en LaTeX, que toma más pasos que una respuesta. */
  disenando: () => boolean = () => false,
) {
  const inicio = Date.now();
  const tope = () => MAX_PASOS + (disenando() ? PASOS_DE_DISENO : 0);
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  const { id: idModelo, modelo, esfuerzo } = await modeloChat(modeloElegido, esfuerzoElegido);
  const instrucciones = [INSTRUCCIONES_CARTERA, reglasCuentasEInternet(web.conBusquedaWeb), REGLAS_DOCUMENTOS, REGLA_LATEX, REGLAS_CARTERA_DOCUMENTOS].join("\n\n");
  const historial = await convertToModelMessages(mensajes.slice(-MAX_HISTORIAL).map(soloTexto));
  // Segundo punto de caché: la conversación hasta aquí, para el turno siguiente.
  const ultimo = historial.at(-1);
  if (ultimo) ultimo.providerOptions = CACHE;
  // Después de la caché: cambia con cada archivo que entrega.
  const nota = notaArchivos(mensajes);
  if (nota) historial.push({ role: "user", content: nota });
  return {
    idModelo,
    herramientas: {
      ...herramientasCartera(),
      ...web.herramientas,
      calcular: herramientaCalcular,
      comparar_precios: herramientaCompararPrecios(web.registro.fuentes),
    },
    opciones: {
      model: modelo,
      instructions: instrucciones,
      messages: [contexto, ...historial],
      stopWhen: ({ steps }: { steps: readonly unknown[] }) => steps.length >= tope(),
      // El último paso va sin herramientas: si el modelo se gastó los demás
      // consultando, igual responde con lo que leyó en vez de terminar sin
      // texto (lo que en pantalla parecía un chat bloqueado).
      prepareStep: ({ stepNumber, messages }: { stepNumber: number; messages: ModelMessage[] }) =>
        stepNumber >= tope() - 1 || Date.now() - inicio > HASTA_CONSULTAR_MS ? pasoFinal(instrucciones, messages) : {},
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
 * persona cierre la pantalla antes. Solo la corta el botón de detener, que deja
 * su marca en la base (`detenerRespuesta`). `terminado` se resuelve cuando la
 * respuesta quedó guardada: la ruta lo espera con `after()`.
 */
export async function responder({
  conversacionId,
  preguntaId,
  usuarioId,
  alQuedarSinSaldo,
  ...entrada
}: EntradaTurno & {
  conversacionId: string;
  preguntaId: string;
  usuarioId: string;
  /** Este chat no corre en Inngest: la ruta avisa que el proveedor no tiene saldo. */
  alQuedarSinSaldo?: () => void;
}) {
  despertarCompilador();
  const { mensajes } = entrada;
  const pedido = mensajes.filter((m) => m.role === "user").slice(-MENSAJES_DEL_PEDIDO).map((m) => textoDe(m).slice(0, 2_000)).join("\n\n");
  const documentos = documentosDelTurno({ usuarioId }, { pedido, conversado: mensajes.map(textoDe) });
  const { idModelo, herramientas, opciones } = await turnoChat(entrada, documentos.disenando);

  const detencion = vigilarDetencion(preguntaId);
  const result = propagateAttributes(
    { traceName: FUNCION, sessionId: conversacionId, userId: usuarioId, tags: ["chat"] },
    () => streamText({ ...opciones, abortSignal: detencion.signal, tools: controlarHerramientas({ ...herramientas, ...documentos.herramientas }) }),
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
      const sinSaldo = esSinSaldo(error);
      if (sinSaldo) alQuedarSinSaldo?.();
      mensajeError = sinSaldo ? mensajeSinSaldo(hayCorreoAlertas()) : (errorDeContexto(error, "el chat")?.message ?? MENSAJE_FALLIDO);
      return mensajeError;
    },
    onEnd: async ({ responseMessage, isAborted }) => {
      detencion.parar();
      try {
        const tieneTexto = responseMessage.parts.some((p) => p.type === "text" && sinLlamadasEscritas(p.text));
        const cortada = (await Promise.resolve(result.finishReason).catch(() => null)) === "length";
        const conTexto: UIMessage =
          isAborted || tieneTexto || documentos.hayDescargas()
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
        }, preguntaId);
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
