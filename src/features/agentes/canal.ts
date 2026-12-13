import { channel } from "inngest/realtime";
import { listoEnVivoSchema, textoEnVivoSchema, trabajoEnVivoSchema } from "@/features/conversaciones/canal";

/**
 * Lo que Hugo va escribiendo en un hilo de Estructuración o Formulación, para
 * verlo mientras contesta. `mensajeId` es el mensaje del equipo que responde.
 * `trabajo` trae lo que va buscando y leyendo, y `listo` avisa que la
 * respuesta ya quedó guardada.
 */
export const canalHiloFase = channel({
  name: (hiloId: string) => `hilo-fase:${hiloId}`,
  topics: {
    texto: { schema: textoEnVivoSchema },
    trabajo: { schema: trabajoEnVivoSchema },
    listo: { schema: listoEnVivoSchema },
  },
});
