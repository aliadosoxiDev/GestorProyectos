import "server-only";
import { z } from "zod";
import { env } from "@/env";
import { MODELOS, modeloPorId } from "@/lib/ai/models";
import { ESFUERZOS, esfuerzoPorDefecto, type Esfuerzo } from "../schemas";
import type { OpcionModelo } from "../types";

/**
 * "mlx-community/Qwen3.8-27B-4bit" → "Qwen3.8 27B".
 * "unsloth/Qwen3.6-35B-A3B-GGUF:UD-Q4_K_M" → "Qwen3.6 35B A3B".
 */
function nombreVisible(id: string): string {
  return (id.split("/").at(-1) ?? id)
    .replace(/:.*$/, "")
    .replace(/-GGUF$/i, "")
    .replace(/-\d+bit$/i, "")
    .replace(/-/g, " ");
}

/** Lo que el worker (Splash) dice de cada modelo en `GET /v1/models`. */
const modelosWorkerSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      reasoning: z.object({ efforts: z.array(z.string()) }).loose().optional(),
    }).loose(),
  ),
});

const ESFUERZOS_VALIDOS = new Set<string>(Object.values(ESFUERZOS));
const esEsfuerzo = (e: string): e is Esfuerzo => ESFUERZOS_VALIDOS.has(e);

/** Niveles que se ofrecen con Claude. */
const ESFUERZOS_CLAUDE: Esfuerzo[] = ["low", "medium", "high", "max"];

/** Cuánto se reutiliza la respuesta de `/v1/models` antes de volver a preguntar. */
const VIGENCIA_MODELOS_MS = 30_000;
let modelosWorker: { hasta: number; opciones: Promise<OpcionModelo[]> } | null = null;

/**
 * Splash sirve un solo modelo por proceso y rechaza con 404 cualquier otro
 * `model`. Por eso se le pregunta cuál tiene cargado y qué niveles de
 * esfuerzo distingue, en vez de suponerlo desde `.env.local`.
 */
async function consultarWorker(): Promise<OpcionModelo[]> {
  const respaldo = [{ id: env.IA_LOCAL_MODELO!, nombre: nombreVisible(env.IA_LOCAL_MODELO!), esfuerzos: ESFUERZOS_CLAUDE }];
  try {
    const res = await fetch(`${env.IA_LOCAL_URL}/models`, {
      headers: env.IA_LOCAL_API_KEY ? { Authorization: `Bearer ${env.IA_LOCAL_API_KEY}` } : {},
      signal: AbortSignal.timeout(3_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { data } = modelosWorkerSchema.parse(await res.json());
    const opciones = data.map((m) => {
      const esfuerzos = (m.reasoning?.efforts ?? []).filter(esEsfuerzo);
      return { id: m.id, nombre: nombreVisible(m.id), esfuerzos: esfuerzos.length > 0 ? esfuerzos : ESFUERZOS_CLAUDE };
    });
    return opciones.length > 0 ? opciones : respaldo;
  } catch (e) {
    console.warn("modelos: no se pudo consultar el worker local, se usa IA_LOCAL_MODELO:", e);
    return respaldo;
  }
}

/**
 * Modelos que la persona puede elegir en el chat, con sus niveles de
 * esfuerzo. El primero es el de por defecto. Con el worker local son los que
 * tiene cargados en este momento.
 */
export async function modelosChat(): Promise<OpcionModelo[]> {
  if (env.IA_PROVEEDOR !== "local") return [{ id: MODELOS.asistente, nombre: nombreVisible(MODELOS.asistente), esfuerzos: ESFUERZOS_CLAUDE }];
  if (!modelosWorker || modelosWorker.hasta < Date.now()) {
    modelosWorker = { hasta: Date.now() + VIGENCIA_MODELOS_MS, opciones: consultarWorker() };
  }
  return modelosWorker.opciones;
}

/**
 * Modelo y esfuerzo del chat ya validados. Un modelo que no está en
 * `modelosChat()` cae al de por defecto, y un esfuerzo que ese modelo no
 * distingue, a su nivel por defecto.
 */
export async function modeloChat(id: string | undefined, esfuerzo: Esfuerzo | undefined) {
  const opciones = await modelosChat();
  const elegido = opciones.find((o) => o.id === id) ?? opciones[0]!;
  return {
    id: elegido.id,
    modelo: modeloPorId(elegido.id),
    esfuerzo: esfuerzo && elegido.esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(elegido.esfuerzos),
  };
}
