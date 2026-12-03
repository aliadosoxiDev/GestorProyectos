import { z } from "zod";

/** Niveles de esfuerzo del chat: etiqueta en pantalla → valor de `reasoning` del AI SDK. */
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

/** Largo máximo de una pregunta. */
export const MAX_CARACTERES_PREGUNTA = 4000;

/**
 * Lo que manda el navegador en cada turno: solo la pregunta nueva. El
 * historial lo lee el servidor de la base, nunca lo trae el cliente.
 */
export const turnoSchema = z.object({
  conversacionId: z.uuid(),
  /** Id del modelo elegido. El servidor lo valida contra los permitidos. */
  modelo: z.string().max(200).optional(),
  esfuerzo: z.enum(Object.values(ESFUERZOS)).optional(),
  mensaje: z.object({
    id: z.string().min(1).max(100),
    role: z.literal("user"),
    parts: z
      .array(z.object({ type: z.string(), text: z.string().optional() }).loose())
      .min(1),
  }),
});

/** Texto de la pregunta: une las partes de texto y descarta el resto. */
export function textoDePregunta(parts: z.infer<typeof turnoSchema>["mensaje"]["parts"]): string {
  return parts
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n")
    .trim();
}
