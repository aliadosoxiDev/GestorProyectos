import { channel } from "inngest/realtime";
import { z } from "zod";
import { textoEnVivoSchema, listoEnVivoSchema, trabajoEnVivoSchema } from "@/features/conversaciones/canal";

export const edicionEnVivoSchema = z.object({
  mensajeId: z.string(),
  cambios: z.array(z.object({ campo: z.string(), indice: z.number().nullable(), texto: z.string() })),
});

/**
 * Lo que Hugo va escribiendo en el hilo de una idea, para verlo mientras
 * contesta. `mensajeId` es el mensaje del equipo que responde. `edicion` trae
 * los campos del perfil que está reescribiendo, para verlos cambiar en la
 * ficha. `trabajo` trae lo que va buscando y leyendo. `listo` avisa que la
 * respuesta ya quedó guardada en la conversación. Va por idea, o por hilo
 * antes de que haya una idea.
 */
export const canalHiloIdea = channel({
  name: (id: string) => `hilo-idea:${id}`,
  topics: {
    texto: { schema: textoEnVivoSchema },
    trabajo: { schema: trabajoEnVivoSchema },
    edicion: { schema: edicionEnVivoSchema },
    listo: { schema: listoEnVivoSchema },
  },
});
