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

/** El perfil a medio escribir de una ronda del ideador. `borrador` es el JSON parcial del modelo. */
export const borradorEnVivoSchema = z.object({ ronda: z.number().int(), borrador: z.unknown() });

/**
 * Cómo va el worker local antes de que haya borrador: cuánto del prompt leyó
 * y cuántos tokens lleva generados (el razonamiento no se ve). Solo con el worker local.
 */
export const avanceEnVivoSchema = z.object({
  ronda: z.number().int(),
  fase: z.enum(["lectura", "generacion"]),
  procesados: z.number(),
  total: z.number(),
  generados: z.number(),
});

/** Cuántos documentos del expediente ya tienen su texto, mientras Hugo espera para leerlos. */
export const extraccionEnVivoSchema = z.object({ listos: z.number().int(), total: z.number().int() });

/**
 * Lo que Hugo va escribiendo mientras arma el perfil en una corrida de
 * ideación, para ver la ficha crecer en vez de esperar sin señales. Va por ideación.
 */
export const canalCorridaIdea = channel({
  name: (ideacionId: string) => `corrida-idea:${ideacionId}`,
  topics: {
    borrador: { schema: borradorEnVivoSchema },
    avance: { schema: avanceEnVivoSchema },
    extraccion: { schema: extraccionEnVivoSchema },
  },
});
