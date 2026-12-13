import { z } from "zod";

export const textoEnVivoSchema = z.object({ mensajeId: z.string(), texto: z.string() });
export const listoEnVivoSchema = z.object({ mensajeId: z.string() });
/** Los pasos de Hugo hasta ahora, como frases, para la línea de trabajo mientras contesta. */
export const trabajoEnVivoSchema = z.object({ mensajeId: z.string(), pasos: z.array(z.string()) });
