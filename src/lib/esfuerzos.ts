/** Niveles de esfuerzo que se eligen en el chat y en los agentes: etiqueta en pantalla → valor de `reasoning` del AI SDK. */
export const ESFUERZOS = {
  Bajo: "low",
  Medio: "medium",
  Alto: "high",
  "Muy alto": "xhigh",
  Máximo: "max",
} as const;
export type Esfuerzo = (typeof ESFUERZOS)[keyof typeof ESFUERZOS];
export const ESFUERZO_POR_DEFECTO: Esfuerzo = "medium";

/** Nivel inicial entre los que ofrece un modelo: medio si lo tiene, si no el primero. */
export function esfuerzoPorDefecto(esfuerzos: readonly Esfuerzo[]): Esfuerzo {
  return esfuerzos.includes(ESFUERZO_POR_DEFECTO) ? ESFUERZO_POR_DEFECTO : (esfuerzos[0] ?? ESFUERZO_POR_DEFECTO);
}

/**
 * Modelo que se puede elegir en el chat o en un agente: `id` va a la API,
 * `nombre` y `logo` (del proveedor, o null si no se reconoce) a la pantalla, y
 * `esfuerzos` son los niveles que el modelo distingue, de menor a mayor.
 */
export type OpcionModelo = { id: string; nombre: string; logo: string | null; esfuerzos: Esfuerzo[] };
