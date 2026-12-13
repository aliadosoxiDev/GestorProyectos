import { z } from "zod";
import { ESFUERZOS } from "@/features/chat/schemas";

/**
 * Modelo y esfuerzo que eligió el equipo en la barra del agente, para el
 * ideador y las respuestas en el hilo. El servidor los valida contra los
 * permitidos y cae a los de por defecto si no sirven.
 */
export const eleccionModeloSchema = z.object({
  modelo: z.string().max(200).optional(),
  esfuerzo: z.enum(Object.values(ESFUERZOS)).optional(),
});
export type EleccionModelo = z.infer<typeof eleccionModeloSchema>;

/**
 * En qué hilo se escribe: uno que ya existe, uno nuevo que abre este envío
 * (con el id que generó el navegador) o, con `hiloId` null, el principal.
 */
export const hiloDestinoSchema = z.object({
  hiloId: z.uuid().nullable(),
  hiloNuevo: z.boolean().default(false),
});
