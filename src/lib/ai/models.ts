import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";

/**
 * Un modelo por rol de agente. Cambiar de proveedor (p. ej. DeepSeek para las
 * pruebas comparativas) se hace aquí, sin tocar los flujos.
 */
export const MODELOS = {
  /** Lee el expediente y evalúa completitud contra la matriz de requisitos. */
  evaluador: "claude-sonnet-5-5",
  /** Redacta el DTS, cronogramas y anexos. */
  formulador: "claude-sonnet-5-5",
  /** Valida pasa/no pasa lo que produce el formulador. */
  validador: "claude-sonnet-5-5",
  /** Tareas baratas y masivas: clasificar y resumir documentos. */
  lector: "claude-haiku-5-5",
} as const;

export type RolAgente = keyof typeof MODELOS;

export function modelo(rol: RolAgente) {
  return anthropic(MODELOS[rol]);
}

/**
 * Opciones por defecto para Claude:
 * - `fallbacks: "default"`: si un clasificador de seguridad rechaza el turno
 *   (falso positivo), la API reintenta en un modelo de respaldo.
 * - `effort`: controla profundidad de razonamiento y costo.
 */
export function opcionesAnthropic({
  effort = "medium",
}: Pick<AnthropicLanguageModelOptions, "effort"> = {}) {
  return {
    anthropic: {
      fallbacks: "default",
      effort,
    } satisfies AnthropicLanguageModelOptions,
  };
}

/** Marca un bloque de contenido como punto de corte del caché de prompts. */
export const CACHE = { anthropic: { cacheControl: { type: "ephemeral" } } } as const;
