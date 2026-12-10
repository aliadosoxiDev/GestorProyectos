import "server-only";
import { env } from "@/env";
import { MODELO_DEEPINFRA, MODELOS, modeloPorId, modelosCargados } from "@/lib/ai/models";
import { ESFUERZOS, esfuerzoPorDefecto, type Esfuerzo } from "../schemas";
import type { OpcionModelo } from "../types";

/**
 * "deepseek-ai/DeepSeek-V4.1-Flash-1017" → "DeepSeek V4.1 Flash".
 * "mlx-community/Qwen3.8-27B-4bit" → "Qwen3.8 27B".
 * "unsloth/Qwen3.6-35B-A3B-GGUF:UD-Q4_K_M" → "Qwen3.6 35B A3B".
 */
function nombreVisible(id: string): string {
  return (id.split("/").at(-1) ?? id)
    .replace(/:.*$/, "")
    .replace(/-GGUF$/i, "")
    .replace(/-\d+bit$/i, "")
    // Sufijo de versión de DeepInfra (mes y día del lanzamiento).
    .replace(/-\d{4}$/, "")
    .replace(/-/g, " ");
}

/**
 * Logo oficial del proveedor (en `public/logos-ia/`) según el id del modelo.
 * Thinking Machines no publica un SVG, se usa el favicon de su sitio.
 */
const LOGOS: [RegExp, string][] = [
  [/claude/i, "/logos-ia/claude.svg"],
  [/qwen/i, "/logos-ia/qwen.svg"],
  [/deepseek/i, "/logos-ia/deepseek.svg"],
  [/inkling/i, "/logos-ia/thinking-machines.png"],
];

function logoProveedor(id: string): string | null {
  return LOGOS.find(([patron]) => patron.test(id))?.[1] ?? null;
}

const ESFUERZOS_VALIDOS = new Set<string>(Object.values(ESFUERZOS));
const esEsfuerzo = (e: string): e is Esfuerzo => ESFUERZOS_VALIDOS.has(e);

/** Niveles que se ofrecen con Claude. */
const ESFUERZOS_CLAUDE: Esfuerzo[] = ["low", "medium", "high", "max"];

/** Niveles de `reasoning_effort` que DeepInfra acepta para DeepSeek. */
const ESFUERZOS_DEEPSEEK: Esfuerzo[] = ["low", "medium", "high"];

/**
 * Modelos que la persona puede elegir en el chat, con sus niveles de
 * esfuerzo. El primero es el de por defecto. Con el worker local son los que
 * tiene cargados en este momento.
 */
export async function modelosChat(): Promise<OpcionModelo[]> {
  if (env.IA_PROVEEDOR === "deepinfra") {
    const id = MODELO_DEEPINFRA;
    return [{ id, nombre: nombreVisible(id), logo: logoProveedor(id), esfuerzos: ESFUERZOS_DEEPSEEK }];
  }
  if (env.IA_PROVEEDOR !== "local") {
    const id = MODELOS.asistente;
    return [{ id, nombre: nombreVisible(id), logo: logoProveedor(id), esfuerzos: ESFUERZOS_CLAUDE }];
  }
  // Sin respuesta del worker la lista queda vacía y el chat avisa al enviar.
  return (await modelosCargados()).map((m) => {
    const esfuerzos = m.esfuerzos.filter(esEsfuerzo);
    return {
      id: m.id,
      nombre: nombreVisible(m.id),
      logo: logoProveedor(m.id),
      esfuerzos: esfuerzos.length > 0 ? esfuerzos : ESFUERZOS_CLAUDE,
    };
  });
}

/**
 * Modelo y esfuerzo del chat ya validados. Un modelo que no está en
 * `modelosChat()` cae al de por defecto, y un esfuerzo que ese modelo no
 * distingue, a su nivel por defecto.
 */
export async function modeloChat(id: string | undefined, esfuerzo: Esfuerzo | undefined) {
  const opciones = await modelosChat();
  const elegido = opciones.find((o) => o.id === id) ?? opciones[0];
  if (!elegido) throw new Error("El worker local no responde o no tiene un modelo cargado");
  return {
    id: elegido.id,
    modelo: modeloPorId(elegido.id),
    esfuerzo: esfuerzo && elegido.esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(elegido.esfuerzos),
  };
}
