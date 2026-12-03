import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { env } from "@/env";
import type { Presupuesto } from "./partes-documento";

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

/** Modelo por id con el proveedor activo (worker local o Claude). */
export function modeloPorId(id: string) {
  return local ? local(id) : anthropic(id);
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

/**
 * Cuánto expediente cabe en una petición al proveedor activo.
 *
 * Claude: ventana de 1M tokens. Se dejan 500K para documentos (el resto es
 * instrucciones, historial y respuesta, y acota el costo de cada llamada).
 * La API admite 600 páginas de PDF y 32 MB por petición. Los archivos viajan
 * en base64 (un tercio más pesados), por eso el tope de bytes es 22 MB.
 *
 * Worker local: el 60 % de `IA_LOCAL_CONTEXTO`, y los PDF siempre como texto
 * porque los modelos locales no leen el archivo.
 */
export function presupuestoExpediente(): Presupuesto {
  if (env.IA_PROVEEDOR === "local") {
    return {
      maxTokens: Math.floor(env.IA_LOCAL_CONTEXTO * 0.6),
      maxPaginasArchivo: 0,
      maxBytesArchivo: 22 * 1024 * 1024,
      pdfComoArchivo: false,
    };
  }
  return { maxTokens: 500_000, maxPaginasArchivo: 500, maxBytesArchivo: 22 * 1024 * 1024, pdfComoArchivo: true };
}

/** Marca un bloque de contenido como punto de corte del caché de prompts (dura 5 minutos). */
export const CACHE = { anthropic: { cacheControl: { type: "ephemeral" } } } as const;

/**
 * Punto de caché que dura una hora, para lo que comparten llamadas espaciadas:
 * el catálogo y la biblioteca de referencia, que se repiten al reevaluar un
 * proyecto tras subir los soportes que faltaban, o entre proyectos de la misma
 * modalidad y línea. Escribirlo cuesta el doble de la entrada normal (el de 5
 * minutos, 1,25 veces) y leerlo lo mismo que el de 5 minutos.
 *
 * Anthropic exige que los puntos de una hora vayan antes que los de 5 minutos.
 */
export const CACHE_1H = { anthropic: { cacheControl: { type: "ephemeral", ttl: "1h" } } } as const;
