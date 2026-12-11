import { channel } from "inngest/realtime";
import { z } from "zod";

export const textoEnVivoSchema = z.object({ mensajeId: z.string(), texto: z.string() });
export const listoEnVivoSchema = z.object({ mensajeId: z.string() });

/**
 * Lo que Hugo va escribiendo en el hilo de una idea, para verlo mientras
 * contesta. `mensajeId` es el mensaje del equipo que responde. `listo` avisa
 * que la respuesta ya quedó guardada en la conversación.
 */
export const canalHiloIdea = channel({
  name: (ideacionId: string) => `hilo-idea:${ideacionId}`,
  topics: {
    texto: { schema: textoEnVivoSchema },
    listo: { schema: listoEnVivoSchema },
  },
});
