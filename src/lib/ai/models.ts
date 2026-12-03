import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { env } from "@/env";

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
  /** Responde preguntas sobre el expediente de un proyecto (chat). */
  asistente: "claude-sonnet-5-5",
  /** Tareas baratas y masivas: clasificar y resumir documentos. */
  lector: "claude-haiku-5-5",
} as const;

export type RolAgente = keyof typeof MODELOS;

/**
 * Worker de inferencia local (compatible con OpenAI) para pruebas sin gastar
 * API. Se activa con `IA_PROVEEDOR=local` en `.env.local`.
 */
const local =
  env.IA_PROVEEDOR === "local"
    ? createOpenAICompatible({
        name: "local",
        // superRefine en env.ts garantiza IA_LOCAL_URL con proveedor local.
        baseURL: env.IA_LOCAL_URL!,
        apiKey: env.IA_LOCAL_API_KEY,
        includeUsage: true,
        supportsStructuredOutputs: true,
      })
    : null;

/** Id del modelo que atiende el rol con el proveedor activo (se guarda en BD). */
export function nombreModelo(rol: RolAgente): string {
  if (env.IA_PROVEEDOR === "local") {
    // superRefine en env.ts garantiza IA_LOCAL_MODELO con proveedor local.
    const pesado = env.IA_LOCAL_MODELO!;
    return rol === "lector" ? (env.IA_LOCAL_MODELO_LECTOR ?? pesado) : pesado;
  }
  return MODELOS[rol];
}

export function modelo(rol: RolAgente) {
  return local ? local(nombreModelo(rol)) : anthropic(MODELOS[rol]);
}

/** "mlx-community/Qwen3.8-27B-4bit" → "Qwen3.8 27B". */
function nombreVisible(id: string): string {
  return (id.split("/").at(-1) ?? id)
    .replace(/-\d+bit$/i, "")
    .replace(/-/g, " ");
}

/**
 * Modelos que la persona puede elegir en el chat. El primero es el de por
 * defecto. Con el worker local se ofrecen los dos que tiene cargados.
 */
export function modelosChat(): { id: string; nombre: string }[] {
  const ids = local
    ? [env.IA_LOCAL_MODELO!, env.IA_LOCAL_MODELO_LECTOR].filter((id): id is string => Boolean(id))
    : [MODELOS.asistente];
  return [...new Set(ids)].map((id) => ({ id, nombre: nombreVisible(id) }));
}

/** Modelo del chat por id. Si no está en `modelosChat()`, usa el de por defecto. */
export function modeloChat(id: string | undefined) {
  const opciones = modelosChat();
  const elegido = opciones.find((o) => o.id === id) ?? opciones[0]!;
  return {
    id: elegido.id,
    modelo: local ? local(elegido.id) : anthropic(elegido.id),
  };
}

/**
 * Opciones por defecto para Claude (otros proveedores las ignoran):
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
