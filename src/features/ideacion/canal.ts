import { channel } from "inngest/realtime";
import { z } from "zod";

export const textoEnVivoSchema = z.object({ mensajeId: z.string(), texto: z.string() });
export const listoEnVivoSchema = z.object({ mensajeId: z.string() });
/** Los pasos de Hugo hasta ahora, como frases, para la línea de trabajo mientras contesta. */
export const trabajoEnVivoSchema = z.object({ mensajeId: z.string(), pasos: z.array(z.string()) });
export const edicionEnVivoSchema = z.object({
  mensajeId: z.string(),
  cambios: z.array(z.object({ campo: z.string(), indice: z.number().nullable(), texto: z.string() })),
});

/**
 * Lo que Hugo va escribiendo en el hilo de una idea, para verlo mientras
 * contesta. `mensajeId` es el mensaje del equipo que responde. `edicion` trae
 * los campos del perfil que está reescribiendo, para verlos cambiar en la
 * ficha. `trabajo` trae lo que va buscando y leyendo. `listo` avisa que la
 * respuesta ya quedó guardada en la conversación.
 */
export const canalHiloIdea = channel({
  name: (ideacionId: string) => `hilo-idea:${ideacionId}`,
  topics: {
    texto: { schema: textoEnVivoSchema },
    trabajo: { schema: trabajoEnVivoSchema },
    edicion: { schema: edicionEnVivoSchema },
    listo: { schema: listoEnVivoSchema },
  },
});
