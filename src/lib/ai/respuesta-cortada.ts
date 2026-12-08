import "server-only";
import { NoObjectGeneratedError } from "ai";

/**
 * Si la respuesta llegó al máximo de salida. Con salida estructurada, el AI SDK
 * intenta leer el JSON cortado dentro de `generateText` y lanza
 * `NoObjectGeneratedError` con `finishReason: "length"`, así que revisar el
 * `finishReason` del resultado no alcanza: hay que mirar también el error.
 */
export function esRespuestaCortada(err: unknown): boolean {
  return NoObjectGeneratedError.isInstance(err) && err.finishReason === "length";
}
