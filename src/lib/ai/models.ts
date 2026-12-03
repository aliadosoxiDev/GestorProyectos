import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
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

/** Lo que el worker (Splash) dice de cada modelo en `GET /v1/models`. */
const modelosWorkerSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      reasoning: z.object({ efforts: z.array(z.string()) }).loose().optional(),
    }).loose(),
  ),
});

/** Un modelo que el worker local tiene cargado y los niveles de esfuerzo que distingue. */
export type ModeloCargado = { id: string; esfuerzos: string[] };

/** Cuánto se reutiliza la respuesta de `/v1/models` antes de volver a preguntar. */
const VIGENCIA_MODELOS_MS = 30_000;
let cacheWorker: { hasta: number; modelos: Promise<ModeloCargado[]> } | null = null;

async function consultarWorker(): Promise<ModeloCargado[]> {
  try {
    const res = await fetch(`${env.IA_LOCAL_URL}/models`, {
      headers: env.IA_LOCAL_API_KEY ? { Authorization: `Bearer ${env.IA_LOCAL_API_KEY}` } : {},
      signal: AbortSignal.timeout(3_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { data } = modelosWorkerSchema.parse(await res.json());
    return data.map((m) => ({ id: m.id, esfuerzos: m.reasoning?.efforts ?? [] }));
  } catch (e) {
    console.warn("modelos: no se pudo consultar el worker local, se usa IA_LOCAL_MODELO:", e);
    return [];
  }
}

/**
 * Modelos que el worker local tiene cargados en este momento. Splash sirve un
 * solo modelo por proceso y rechaza con 404 cualquier otro `model`, así que se
 * le pregunta en vez de suponerlo desde `.env.local`. Lista vacía si no hay
 * worker local o no responde.
 */
export async function modelosCargados(): Promise<ModeloCargado[]> {
  if (env.IA_PROVEEDOR !== "local") return [];
  if (!cacheWorker || cacheWorker.hasta < Date.now()) {
    cacheWorker = { hasta: Date.now() + VIGENCIA_MODELOS_MS, modelos: consultarWorker() };
  }
  return cacheWorker.modelos;
}

/**
 * Id del modelo que atiende el rol con el proveedor activo (se guarda en BD).
 * Con el worker local se prefiere el de `.env.local` si está cargado y, si no,
 * el que el worker tenga cargado.
 */
export async function nombreModelo(rol: RolAgente): Promise<string> {
  if (env.IA_PROVEEDOR !== "local") return MODELOS[rol];
  // superRefine en env.ts garantiza IA_LOCAL_MODELO con proveedor local.
  const pesado = env.IA_LOCAL_MODELO!;
  const configurado = rol === "lector" ? (env.IA_LOCAL_MODELO_LECTOR ?? pesado) : pesado;
  const cargados = await modelosCargados();
  if (cargados.length === 0 || cargados.some((m) => m.id === configurado)) return configurado;
  return cargados.find((m) => m.id === pesado)?.id ?? cargados[0]!.id;
}

export async function modelo(rol: RolAgente) {
  return local ? local(await nombreModelo(rol)) : anthropic(MODELOS[rol]);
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
