import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ToolSet } from "ai";
import { Agent, fetch as undiciFetch } from "undici";
import { z } from "zod";
import { env } from "@/env";
import { herramientasBusqueda, type RegistroBusquedaLocal } from "./herramientas/busqueda-local";
import type { Esfuerzo } from "@/lib/esfuerzos";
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
  /** Propone la idea de un proyecto en ideación, investigando en internet y en lo subido. */
  ideador: "claude-sonnet-5-5",
  /** Arma el presupuesto desde el expediente y busca en internet los precios que faltan. */
  presupuestador: "claude-sonnet-5-5",
  /** Saca de proyectos aprobados los criterios de una línea de inversión. */
  criterios: "claude-sonnet-5-5",
  /** Responde preguntas sobre el expediente de un proyecto (chat). */
  asistente: "claude-sonnet-5-5",
  /** Tareas baratas y masivas: clasificar y resumir documentos. */
  lector: "claude-haiku-5-5",
} as const;

export type RolAgente = keyof typeof MODELOS;

/**
 * Con `IA_PROVEEDOR=deepinfra` todos los roles usan DeepSeek V4.1 Flash en
 * DeepInfra (contexto de 1M tokens). Ve imágenes, pero no lee PDF: recibe el texto extraído, y
 * el de los escaneos sale del OCR con Claude (`lib/ai/ocr.ts`).
 */
export const MODELO_DEEPINFRA = "deepseek-ai/DeepSeek-V4.1-Flash-1214";

/**
 * Una llamada que no dice cuánto razonar va sin razonar. Sin el campo decide
 * DeepInfra según la versión: la 1017 no razonaba y la 1214 razona hasta agotar
 * `maxOutputTokens` sin escribir la respuesta.
 */
export const conRazonamientoExplicito = (cuerpo: Record<string, unknown>) => ({ ...cuerpo, reasoning_effort: cuerpo.reasoning_effort ?? "none" });

/** DeepInfra expone una API compatible con la de OpenAI. */
const deepinfra =
  env.IA_PROVEEDOR === "deepinfra"
    ? createOpenAICompatible({
        name: "deepinfra",
        baseURL: "https://api.deepinfra.com/v1/openai",
        // superRefine en env.ts garantiza la llave con este proveedor.
        apiKey: env.DEEPINFRA_API_KEY!,
        includeUsage: true,
        supportsStructuredOutputs: true,
        transformRequestBody: conRazonamientoExplicito,
      })
    : null;

/**
 * Cuánto se espera al worker local. El `fetch` de Node corta a los 300 s sin
 * cabeceras o sin datos, y el worker puede tardar más que eso solo en leer un
 * expediente grande antes del primer token: con ese corte, el AI SDK reintentaba
 * y la ideación se perdía entera.
 */
const ESPERA_WORKER_MS = 30 * 60_000;
const despachadorWorker = new Agent({ headersTimeout: ESPERA_WORKER_MS, bodyTimeout: ESPERA_WORKER_MS });
const fetchWorker = ((input: Parameters<typeof undiciFetch>[0], init?: Parameters<typeof undiciFetch>[1]) =>
  undiciFetch(input, { ...init, dispatcher: despachadorWorker })) as unknown as typeof globalThis.fetch;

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
        fetch: fetchWorker,
        includeUsage: true,
        supportsStructuredOutputs: true,
      })
    : null;

/** Lo que el worker (Splash) dice de cada modelo en `GET /v1/models`. */
const modelosWorkerSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      context_length: z.number().int().positive().optional(),
      vision: z.boolean().optional(),
      reasoning: z.object({ efforts: z.array(z.string()) }).loose().optional(),
    }).loose(),
  ),
});

/** `GET /status` (fuera de `/v1`): el contexto con que arrancó el worker según la RAM que reservó. */
const estadoWorkerSchema = z.object({ maximum_context_tokens: z.number().int().positive() }).loose();

/** Un modelo que el worker local tiene cargado y los niveles de esfuerzo que distingue. */
export type ModeloCargado = { id: string; esfuerzos: string[]; vision?: boolean };

/** Lo que el worker local tiene cargado ahora y cuánto contexto admite. */
type EstadoWorker = { modelos: ModeloCargado[]; contexto: number | null };

/** Contexto que se asume si el worker no lo informa. */
const CONTEXTO_LOCAL_POR_DEFECTO = 131_072;

/** Cuánto se reutiliza la respuesta del worker antes de volver a preguntar. */
const VIGENCIA_ESTADO_MS = 30_000;
let cacheWorker: { hasta: number; estado: Promise<EstadoWorker> } | null = null;

async function getWorker(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: env.IA_LOCAL_API_KEY ? { Authorization: `Bearer ${env.IA_LOCAL_API_KEY}` } : {},
    signal: AbortSignal.timeout(3_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.json();
}

async function consultarWorker(): Promise<EstadoWorker> {
  // IA_LOCAL_URL termina en /v1, y /status cuelga de la raíz.
  const [modelos, estado] = await Promise.allSettled([
    getWorker(`${env.IA_LOCAL_URL}/models`).then((j) => modelosWorkerSchema.parse(j).data),
    getWorker(new URL("/status", env.IA_LOCAL_URL).href).then((j) => estadoWorkerSchema.parse(j)),
  ]);
  if (modelos.status === "rejected") {
    console.warn("modelos: no se pudo consultar el worker local:", modelos.reason);
    return { modelos: [], contexto: null };
  }
  const data = modelos.value;
  // Sin /status, el que anuncia el modelo (puede ser más de lo que el worker reservó).
  const contexto =
    estado.status === "fulfilled" ? estado.value.maximum_context_tokens : (data[0]?.context_length ?? null);
  return { modelos: data.map((m) => ({ id: m.id, esfuerzos: m.reasoning?.efforts ?? [], ...(m.vision && { vision: true }) })), contexto };
}

/**
 * Estado del worker local, consultado a lo sumo cada 30 s. Splash sirve un
 * solo modelo por proceso y rechaza con 404 cualquier otro `model`, así que
 * se le pregunta en vez de fijarlo en `.env.local`.
 */
function estadoWorker(): Promise<EstadoWorker> {
  if (!cacheWorker || cacheWorker.hasta < Date.now()) {
    cacheWorker = { hasta: Date.now() + VIGENCIA_ESTADO_MS, estado: consultarWorker() };
  }
  return cacheWorker.estado;
}

/** Las peticiones que el worker atiende ahora, según `GET /status`. */
const peticionesWorkerSchema = z
  .object({
    active_requests: z.array(
      z
        .object({
          phase: z.string(),
          prompt_tokens: z.number(),
          prompt_processed: z.number(),
          generated_tokens: z.number(),
        })
        .loose(),
    ),
  })
  .loose();

/**
 * Cómo va la petición más grande del worker local: leyendo el prompt
 * (`lectura`) o generando (`generacion`, que incluye el razonamiento que no se
 * ve). El worker no dice de quién es cada petición: la del ideador es la de
 * prompt más largo. Null sin worker local, si no responde o si no atiende nada.
 */
export type AvanceWorker = { fase: "lectura" | "generacion"; procesados: number; total: number; generados: number };

export async function avanceWorker(): Promise<AvanceWorker | null> {
  if (env.IA_PROVEEDOR !== "local") return null;
  try {
    const { active_requests } = peticionesWorkerSchema.parse(await getWorker(new URL("/status", env.IA_LOCAL_URL).href));
    const mayor = active_requests.toSorted((a, b) => b.prompt_tokens - a.prompt_tokens)[0];
    if (!mayor) return null;
    return {
      fase: mayor.phase === "prefill" ? "lectura" : "generacion",
      procesados: mayor.prompt_processed,
      total: mayor.prompt_tokens,
      generados: mayor.generated_tokens,
    };
  } catch {
    return null;
  }
}

/** Modelos que el worker local tiene cargados. Lista vacía si no hay worker local o no responde. */
export async function modelosCargados(): Promise<ModeloCargado[]> {
  if (env.IA_PROVEEDOR !== "local") return [];
  return (await estadoWorker()).modelos;
}

/** Id del modelo que atiende el rol con el proveedor activo (se guarda en BD). */
export async function nombreModelo(rol: RolAgente): Promise<string> {
  if (env.IA_PROVEEDOR === "deepinfra") return MODELO_DEEPINFRA;
  if (env.IA_PROVEEDOR !== "local") return MODELOS[rol];
  const [cargado] = await modelosCargados();
  if (!cargado) throw new Error(`El worker local no responde en ${env.IA_LOCAL_URL} o no tiene un modelo cargado`);
  return cargado.id;
}

export async function modelo(rol: RolAgente) {
  return modeloPorId(await nombreModelo(rol));
}

/** Modelo por id con el proveedor activo (worker local, DeepInfra o Claude). */
export function modeloPorId(id: string) {
  if (local) return local(id);
  if (deepinfra) return deepinfra(id);
  return anthropic(id);
}

/**
 * Si el modelo con que conversa Hugo ve las imágenes que se le mandan. Claude y
 * DeepSeek V4.1 sí (en DeepInfra llevan la etiqueta `vision`, y la 1214 leyó bien
 * un cuadro de prueba el 2027-01-02). El local, solo si el worker lo dice.
 */
export async function modeloVeImagenes(id: string): Promise<boolean> {
  if (env.IA_PROVEEDOR !== "local") return true;
  return (await modelosCargados()).some((m) => m.id === id && m.vision);
}

/**
 * El modelo que mira páginas y documentos terminados. El worker local, si el que tiene
 * cargado ve. Con DeepSeek mira el lector de Claude, con la misma llave del OCR:
 * DeepSeek ve imágenes, pero no abre un PDF. Null si no hay con qué.
 */
export async function modeloVision() {
  const visual = (await modelosCargados()).find((m) => m.vision);
  if (local && visual) return { model: local(visual.id), temperature: 0 };
  return env.ANTHROPIC_API_KEY ? { model: anthropic(MODELOS.lector) } : null;
}

/**
 * Búsqueda en internet y herramientas de lectura para un agente. Con Claude es
 * la búsqueda del servidor de Anthropic (cada búsqueda se cobra aparte de los
 * tokens, por eso va con tope). Con DeepSeek o el worker local son las
 * herramientas `buscar_web` y `leer_pagina` que ejecuta la app (Tavily o
 * SearXNG), y `local` guarda lo que el modelo buscó y leyó, porque esas fuentes
 * no salen en `result.sources`. Sin buscador web configurado (`TAVILY_API_KEY`
 * ni `SEARXNG_URL`), `conBusquedaWeb` es `false` pero se conservan `leer_pagina`
 * y las consultas estructuradas locales.
 */
export function busquedaWeb({ maxUses }: { maxUses: number }) {
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0, creditosTavily: 0 };
  const { lectura, busqueda } = herramientasBusqueda({ maxBusquedas: maxUses, registro });
  if (env.IA_PROVEEDOR !== "anthropic") {
    return {
      herramientas: { ...busqueda, ...lectura },
      local: registro,
      registro,
      conBusquedaWeb: Boolean(busqueda),
    };
  }
  const herramientas: ToolSet = {
    ...lectura,
    web_search: anthropic.tools.webSearch_20260318({
      maxUses,
      // Sin país: la API rechaza `country: "CO"` con 400 ("Country code CO is
      // not supported") y la búsqueda entera falla. La zona horaria basta para
      // que priorice resultados de Colombia.
      userLocation: { type: "approximate", timezone: "America/Bogota" },
    }),
  };
  return { herramientas, local: null, registro, conBusquedaWeb: true };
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
 * Cuánto razonar al pasar a una ficha o a un formato lo que ya está leído.
 * DeepSeek, si razona en ese paso, a veces entrega la ficha casi vacía o la
 * corta. Los demás proveedores usan el nivel pedido
 * (docs/incidentes/2026-12-ideas-casi-vacias-con-deepseek.md).
 */
export const razonamientoFicha = (esfuerzo: Esfuerzo): Esfuerzo | "none" => (env.IA_PROVEEDOR === "deepinfra" ? "none" : esfuerzo);

/**
 * Muestreo sin azar para los agentes que dan veredictos: el mismo expediente
 * debe dar el mismo resultado. Solo fuera de Claude: los modelos de Claude
 * con `effort` pueden rechazar los parámetros de muestreo. Sin esto, el worker
 * usa su temperatura por defecto y el cumplimiento de un mismo proyecto varió
 * entre 67 % y 86 % de una evaluación a otra.
 */
export function muestreoDeterminista(): { temperature?: number; seed?: number } {
  return env.IA_PROVEEDOR === "anthropic" ? {} : { temperature: 0, seed: 42 };
}

/**
 * Cuánto expediente cabe en una petición al proveedor activo.
 *
 * Claude: ventana de 1M tokens. Se dejan 500K para documentos (el resto es
 * instrucciones, historial y respuesta, y acota el costo de cada llamada).
 * La API admite 600 páginas de PDF y 32 MB por petición. Los archivos viajan
 * en base64 (un tercio más pesados), por eso el tope de bytes es 22 MB.
 *
 * DeepSeek en DeepInfra: también 1M tokens y el mismo margen, pero los PDF
 * siempre como texto porque no lee el archivo.
 *
 * Worker local: el 60 % del contexto con que arrancó el worker (`/status`),
 * y los PDF siempre como texto porque los modelos locales no leen el archivo.
 */
export async function presupuestoExpediente(): Promise<Presupuesto> {
  if (env.IA_PROVEEDOR === "deepinfra") {
    return { maxTokens: 500_000, maxPaginasArchivo: 0, maxBytesArchivo: 22 * 1024 * 1024, pdfComoArchivo: false };
  }
  if (env.IA_PROVEEDOR === "local") {
    const contexto = (await estadoWorker()).contexto ?? CONTEXTO_LOCAL_POR_DEFECTO;
    return {
      maxTokens: Math.floor(contexto * 0.6),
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
