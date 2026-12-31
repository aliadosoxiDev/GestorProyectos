import type { ModelMessage } from "ai";

/**
 * Hasta cuándo se retoma un turno cortado. Retomar tomó hasta 86 segundos al
 * medirlo, y la función de Inngest tiene 300 (`maxDuration`).
 */
export const MAX_MS_PARA_RETOMAR = 170_000;

/** Lo que lee Hugo al retomar: sin esto vuelve a gastar el tope en la misma cuenta. */
export const PEDIDO_RETOMAR =
  "Te quedaste sin espacio, casi siempre por pensar de más, y no alcanzaste a terminar. Retoma desde lo que ya leíste e hiciste, sin repetirlo. " +
  "Decide rápido y no hagas las cuentas en el razonamiento: escríbelas en el código o ponlas directo en el documento. " +
  "Si hay dos formas válidas, toma la más simple y dilo en la respuesta. Al final escríbele al equipo tu respuesta completa.";

/** Lo que alcanzó a hacer un turno cortado y el pedido de seguir desde ahí. */
export function mensajesParaRetomar(hechos: readonly ModelMessage[]): ModelMessage[] {
  return [...mensajesHechos(hechos), { role: "user", content: PEDIDO_RETOMAR }];
}

/**
 * Lo que alcanzó a hacer un turno cortado: hasta el último resultado de una
 * herramienta y sin las llamadas que quedaron a medias.
 * Una llamada sin resultado hace fallar la siguiente petición, y pasa cuando el
 * corte llega con un archivo listo y otro sin terminar.
 */
export function mensajesHechos(hechos: readonly ModelMessage[]): ModelMessage[] {
  const contestadas = new Set(
    hechos.flatMap((m) => (m.role === "tool" ? m.content.flatMap((p) => (p.type === "tool-result" ? [p.toolCallId] : [])) : [])),
  );
  return hechos.slice(0, hechos.findLastIndex((m) => m.role === "tool") + 1).map((m): ModelMessage =>
    m.role === "assistant" && typeof m.content !== "string"
      ? { ...m, content: m.content.filter((p) => p.type !== "tool-call" || p.providerExecuted || contestadas.has(p.toolCallId)) }
      : m,
  );
}
