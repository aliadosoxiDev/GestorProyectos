import { z } from "zod";
import { MAX_ADJUNTOS_MENSAJE } from "./domain/adjuntos";
import { operacionEstructuralSchema } from "@/features/mga/schemas";
import { MAX_TEXTO_MENSAJE } from "@/features/conversaciones/conversacion";
import { eleccionModeloSchema, hiloDestinoSchema } from "@/features/conversaciones/schemas";
import { archivoSchema, sha256Schema } from "@/features/expediente/schemas";
import { pantallaSchema } from "@/features/proyectos/pantalla";

/** Lo que el equipo le escribe a Hugo en un hilo del proyecto. */
export const mensajeFaseSchema = z.object({
  proyectoId: z.uuid(),
  ...hiloDestinoSchema.shape,
  texto: z.string().trim().min(1, "Escribe algo").max(MAX_TEXTO_MENSAJE),
  ...eleccionModeloSchema.shape,
  pantalla: pantallaSchema.optional(),
  /** Los archivos del chat que van con el mensaje, ya subidos con `registrarAdjunto`. */
  adjuntos: z.array(z.uuid()).max(MAX_ADJUNTOS_MENSAJE, `Máximo ${MAX_ADJUNTOS_MENSAJE} archivos por mensaje`).default([]),
});

/** Un archivo del chat recién subido al almacén. */
export const registrarAdjuntoSchema = archivoSchema.extend({
  storagePath: z.string().min(1).max(600),
  sha256: sha256Schema.nullable().default(null),
  /** Id del archivo en Google Drive, si se trajo de allá. */
  driveId: z.string().min(1).max(200).nullable().default(null),
});

/** Pasar al expediente un archivo que se adjuntó solo al chat. */
export const pasarAdjuntoSchema = z.object({ proyectoId: z.uuid(), adjuntoId: z.uuid() });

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

const MAX_CORRECCION = 400;

/** Los datos que cambian al idear: la tarjeta los muestra uno por uno para revisarlos antes de confirmar. */
export const propuestaIdeaSchema = z.object({
  cambios: z
    .array(
      z.object({
        dato: z.string().trim().min(1).describe("Qué dato es, en pocas palabras: «Sedes con computadores», «Línea de inversión»."),
        antes: z.string().trim().nullable().describe("Lo que dicen hoy la ficha o la idea. Null si no lo dicen."),
        despues: z.string().trim().min(1).describe("Cómo queda, corto: la cifra o la frase, con «por confirmar» si el equipo no la ha cerrado."),
        fuente: z.string().trim().nullable().describe("El documento con su página u hoja, o «el equipo, en este chat». Null si no la sabes."),
      }),
    )
    .max(20)
    .describe("Cada dato que cambia o que se fija, uno por fila, con el mismo valor que en las indicaciones. El equipo los revisa y los corrige en la tarjeta. Vacío si no cambia ningún dato."),
  cambiaAlcance: z
    .boolean()
    .describe("true si lo que pide el equipo cambia o fija qué cubre el proyecto: municipios, sedes, componentes o cantidades por sede."),
});

/** Deshacer lo que Hugo cambió en su sitio con una respuesta. */
export const deshacerEdicionFaseSchema = z.object({
  proyectoId: z.uuid(),
  mensajeId: z.uuid(),
});

/** Confirmar la propuesta que Hugo dejó como tarjeta en su respuesta. */
export const confirmarPropuestaFaseSchema = z.object({
  proyectoId: z.uuid(),
  mensajeId: z.uuid(),
  /** Los datos de la tarjeta que la persona corrigió: la fila y cómo debe quedar. */
  correcciones: z.array(z.object({ fila: z.number().int().min(0), valor: z.string().trim().min(1).max(MAX_CORRECCION) })).max(20).optional(),
  ...eleccionModeloSchema.shape,
});

export type CorreccionPropuesta = NonNullable<z.infer<typeof confirmarPropuestaFaseSchema>["correcciones"]>[number];

const vaciarSchema = z.object({
  op: z.literal("vaciar"),
  id: z.string().trim().min(1).describe('El id del elemento, o "evaluacion".'),
  campos: z
    .array(z.enum(["padreId", "codigoOficial", "coordenadas", "papel", "objetivoId", "codigoDnp", "unidad", "componenteId", "meta", "metodo", "anioInicio", "horizonteAnios", "parametros"]))
    .min(1)
    .describe("Los campos que quedan sin valor."),
});

/** Las operaciones sobre el modelo como las pide Hugo: las del panel y `vaciar`. */
export const operacionDeHugoSchema = z.discriminatedUnion("op", [...operacionEstructuralSchema.options, vaciarSchema]);
export type OperacionDeHugo = z.infer<typeof operacionDeHugoSchema>;
