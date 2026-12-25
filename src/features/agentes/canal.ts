import { channel } from "inngest/realtime";
import { edicionEnVivoSchema } from "@/features/ideacion/canal";
import { listoEnVivoSchema, textoEnVivoSchema, trabajoEnVivoSchema } from "@/features/conversaciones/canal";

/**
 * Lo que Hugo va escribiendo en un hilo del proyecto, para
 * verlo mientras contesta. `mensajeId` es el mensaje del equipo que responde.
 * `trabajo` trae lo que va buscando y leyendo, `edicion`, los campos de la ficha de
 * la idea que está reescribiendo, y `listo` avisa que la
 * respuesta ya quedó guardada.
 */
export const canalHiloFase = channel({
  name: (hiloId: string) => `hilo-fase:${hiloId}`,
  topics: {
    texto: { schema: textoEnVivoSchema },
    trabajo: { schema: trabajoEnVivoSchema },
    edicion: { schema: edicionEnVivoSchema },
    listo: { schema: listoEnVivoSchema },
  },
});
