import "server-only";
import { env } from "@/env";

/** Lo que se le agrega a las instrucciones en el último paso. */
export const CIERRE = `

Ya no puedes usar herramientas en este turno. Responde ahora con lo que leíste: di qué encontraste con su cita y qué no apareció en la biblioteca.`;

/**
 * Ajustes del último paso. El worker local (llama.cpp) ignora
 * `toolChoice: "none"`, así que ahí se quitan las herramientas. Con Claude se
 * dejan definidas: Anthropic rechaza un historial con llamadas a herramientas
 * si no van en la petición.
 */
export function pasoFinal(instrucciones: string) {
  return {
    instructions: instrucciones + CIERRE,
    toolChoice: "none" as const,
    ...(env.IA_PROVEEDOR === "local" ? { activeTools: [] } : {}),
  };
}
