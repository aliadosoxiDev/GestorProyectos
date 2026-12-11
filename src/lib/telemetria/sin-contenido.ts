import type { ReadableSpan, Span, SpanProcessor } from "@opentelemetry/sdk-trace-node";

/** El contexto de `onStart`, sin depender de `@opentelemetry/api` directamente. */
type Context = Parameters<SpanProcessor["onStart"]>[1];

/**
 * Atributos que pueden salir hacia un Langfuse remoto: la medición de cada
 * llamada (modelo, parámetros, tokens, tiempos, motivo de cierre, qué
 * herramienta se llamó) y lo que Langfuse necesita para armar la traza y la
 * sesión. Es una lista blanca: un atributo que no está aquí se quita, así que
 * uno nuevo del AI SDK (`ai.request.text`, `ai.documents`…) no sale por
 * omisión. Los prompts, el expediente, los documentos del proyecto, las
 * respuestas y los argumentos y resultados de las herramientas quedan fuera
 * porque no están en la lista.
 */
const CLAVES_DE_MEDICION = new Set([
  // Langfuse: nombre, usuario, sesión y etiquetas de la traza
  // (`propagateAttributes`), y los campos de la observación que no son texto.
  "langfuse.trace.name",
  "langfuse.trace.tags",
  "langfuse.user.id",
  "langfuse.session.id",
  "user.id",
  "session.id",
  "langfuse.observation.type",
  "langfuse.observation.level",
  "langfuse.observation.completion_start_time",
  "langfuse.observation.model.name",
  "langfuse.observation.model.parameters",
  "langfuse.observation.usage_details",
  "langfuse.observation.cost_details",
  "langfuse.environment",
  "langfuse.release",
  "langfuse.version",
  "langfuse.internal.as_root",
  "langfuse.internal.is_app_root",
  // GenAI SemConv, que es lo que emite `@ai-sdk/otel`.
  "gen_ai.operation.name",
  "gen_ai.provider.name",
  "gen_ai.system",
  "gen_ai.agent.name",
  "gen_ai.output.type",
  "gen_ai.tool.name",
  "gen_ai.tool.type",
  "gen_ai.tool.call.id",
  "gen_ai.execute_tool.duration",
  // Formato anterior del AI SDK, que la integración todavía emite en algunos spans.
  "ai.operationId",
  "ai.telemetry.functionId",
  "ai.model.id",
  "ai.model.provider",
  "ai.response.id",
  "ai.response.model",
  "ai.response.finishReason",
  "ai.response.timestamp",
  "ai.response.msToFinish",
  "ai.response.msToFirstChunk",
  "ai.response.avgOutputTokensPerSecond",
  "ai.stream.msToFirstChunk",
  "ai.toolCall.id",
  "ai.toolCall.name",
  // Errores: el código HTTP del proveedor y el tipo de la excepción, no su
  // mensaje, que puede citar lo que devolvió el proveedor o una herramienta.
  "http.response.status_code",
  "exception.type",
]);

/** Familias enteras que son solo números o configuración: tokens, parámetros, ids y tiempos. */
const PREFIJOS_DE_MEDICION = [
  "gen_ai.request.",
  "gen_ai.response.",
  "gen_ai.usage.",
  "gen_ai.client.",
  "ai.usage.",
] as const;

export function esMedicion(clave: string): boolean {
  return CLAVES_DE_MEDICION.has(clave) || PREFIJOS_DE_MEDICION.some((prefijo) => clave.startsWith(prefijo));
}

/** Quita en el lugar todo atributo que no sea medición y devuelve cuántos quitó. */
export function dejarSoloMedicion(atributos: Record<string, unknown>): number {
  let quitados = 0;
  for (const clave of Object.keys(atributos)) {
    if (!esMedicion(clave)) {
      delete atributos[clave];
      quitados++;
    }
  }
  return quitados;
}

/**
 * Deja el span solo con medición: sus atributos, los de sus eventos (la
 * excepción registrada trae `exception.message` y `exception.stacktrace`) y el
 * mensaje del estado de error, que el AI SDK llena con `error.message`.
 */
export function limpiarSpan(span: ReadableSpan): void {
  dejarSoloMedicion(span.attributes as Record<string, unknown>);
  for (const evento of span.events) {
    if (evento.attributes) dejarSoloMedicion(evento.attributes as Record<string, unknown>);
  }
  delete (span.status as { message?: string }).message;
}

/**
 * Si Langfuse corre en esta máquina. Es la única condición para conservar el
 * contenido: ahí sirve para depurar y no sale del equipo. Sin URL, el SDK usa
 * Langfuse Cloud, y una URL que no se puede leer también cuenta como remota.
 */
export function esLangfuseLocal(baseUrl: string | undefined): boolean {
  if (!baseUrl) return false;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * Si los spans salen con prompts, documentos y respuestas. Siempre hacia un
 * Langfuse local. Hacia uno remoto solo con `LANGFUSE_CONTENIDO=true`, una
 * excepción explícita para depurar en producción que se apaga quitando la
 * variable. Cualquier otro valor deja el filtro puesto.
 */
export function conservaContenido(baseUrl: string | undefined, bandera: string | undefined): boolean {
  return esLangfuseLocal(baseUrl) || bandera === "true";
}

/**
 * Envuelve el procesador que exporta para que reciba cada span limpio, salvo
 * que `conservarContenido` diga lo contrario. Se filtra aquí, en un solo punto,
 * y no con `recordInputs: false` en cada llamada, para que una llamada nueva
 * que olvide la opción no mande documentos de un proyecto a un tercero.
 */
export function sinContenido(destino: SpanProcessor, conservarContenido: boolean): SpanProcessor {
  return {
    onStart: (span: Span, contexto: Context) => destino.onStart(span, contexto),
    onEnd: (span: ReadableSpan) => {
      if (!conservarContenido) limpiarSpan(span);
      destino.onEnd(span);
    },
    forceFlush: () => destino.forceFlush(),
    shutdown: () => destino.shutdown(),
  };
}
