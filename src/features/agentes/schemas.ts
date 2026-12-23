import { z } from "zod";
import { MAX_TEXTO_MENSAJE } from "@/features/conversaciones/conversacion";
import { eleccionModeloSchema, hiloDestinoSchema } from "@/features/conversaciones/schemas";
import { pantallaSchema } from "@/features/proyectos/pantalla";
import { FASES_AGENTE } from "./domain/fases";

/** Lo que el equipo le escribe a Hugo en un hilo de Estructuración o Formulación. */
export const mensajeFaseSchema = z.object({
  proyectoId: z.uuid(),
  fase: z.enum(FASES_AGENTE),
  ...hiloDestinoSchema.shape,
  texto: z.string().trim().min(1, "Escribe algo").max(MAX_TEXTO_MENSAJE),
  ...eleccionModeloSchema.shape,
  pantalla: pantallaSchema.optional(),
});

export const detenerRespuestaFaseSchema = z.object({
  hiloId: z.uuid(),
  /** El mensaje del equipo que Hugo está contestando. */
  mensajeId: z.uuid(),
});

/** Una respuesta que Hugo le sugiere al equipo para seguir con un clic. */
export const opcionSugeridaSchema = z.object({
  etiqueta: z.string().describe("Texto corto del botón, de 2 a 6 palabras."),
  mensaje: z.string().describe("Lo que te manda el equipo al tocarlo, completo y entendible sin leer el chat."),
});

/** Antes de que haya una idea, una respuesta sugerida también puede lanzar la ideación. */
export const opcionConIdearSchema = opcionSugeridaSchema.extend({
  accion: z
    .enum(["escribir", "idear"])
    .describe(
      "escribir: el clic te manda el mensaje. idear: el clic lanza la ideación y el mensaje son las indicaciones completas para el ideador, sin saludos ni frases como «voy a pulsar Idear», en menos de 3000 caracteres.",
    ),
});

/** Deshacer lo que Hugo cambió en su sitio con una respuesta. */
export const deshacerEdicionFaseSchema = z.object({
  proyectoId: z.uuid(),
  fase: z.enum(FASES_AGENTE),
  mensajeId: z.uuid(),
});

/** Confirmar la propuesta que Hugo dejó como tarjeta en su respuesta. */
export const confirmarPropuestaFaseSchema = z.object({
  proyectoId: z.uuid(),
  fase: z.enum(FASES_AGENTE),
  mensajeId: z.uuid(),
});
