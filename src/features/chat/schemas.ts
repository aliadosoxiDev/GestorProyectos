import { z } from "zod";
import { ESFUERZOS } from "@/lib/esfuerzos";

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
