import { z } from "zod";

/** Decisión humana sobre una evaluación. */
export const revisionSchema = z.object({
  evaluacionId: z.uuid(),
  aprobada: z.boolean(),
  comentario: z.string().trim().max(5000).nullable(),
});

/** Respuesta a una comprobación del catálogo. */
const respuestaComprobacionSchema = z.object({
  id: z.string().describe("Id exacto de la comprobación, p. ej. OXIR-14.3."),
  respuesta: z.enum(["si", "no", "no_aplica"]),
  evidencia: z.string().describe("Documento donde se vio y qué dice, o qué falta. Una o dos frases."),
});

/** Cuántos soportes cita un requisito. DeepSeek enumeraba fichas por decenas y a veces repetía la lista hasta agotar la salida. */
export const MAX_SOPORTES = 10;

/**
 * El veredicto del agente sobre un requisito. Las comprobaciones van antes
 * del veredicto para que el modelo las responda primero.
 */
export const resultadoEvaluadorSchema = z.object({
  codigo: z.string().describe("Código exacto del requisito evaluado."),
  comprobaciones: z
    .array(respuestaComprobacionSchema)
    .describe("Respuesta a cada comprobación del requisito. Vacío si el requisito no trae comprobaciones."),
  veredicto: z.enum(["cumple", "parcial", "no_cumple", "no_aplica"]),
  justificacion: z
    .string()
    .describe("Por qué se asigna el veredicto, citando lo encontrado en los documentos."),
  documentosSoporte: z
    .array(z.string())
    .describe(`Nombres exactos de los documentos del expediente que soportan el veredicto. Los ${MAX_SOPORTES} más importantes como máximo.`),
  accionRequerida: z
    .string()
    .nullable()
    .describe("Qué debe aportar o corregir la entidad. null si cumple o no aplica."),
});

/** Salida estructurada del agente evaluador. */
export const salidaEvaluadorSchema = z.object({
  resumen: z
    .string()
    .describe("Resumen ejecutivo del estado del expediente, en 1 a 3 párrafos."),
  riesgos: z
    .array(
      z.object({
        codigo: z
          .string()
          .nullable()
          .describe("Código exacto del requisito del catálogo al que se ancla el riesgo. null solo si no toca ningún requisito."),
        severidad: z
          .enum(["alta", "media", "baja"])
          .describe("alta: puede impedir la viabilidad. media: exige corregir antes de radicar. baja: conviene mejorarlo."),
        descripcion: z.string().describe("El riesgo en una o dos frases, citando el documento o la norma."),
      }),
    )
    .describe("Riesgos o debilidades que pueden afectar la viabilidad del proyecto."),
  resultados: z.array(resultadoEvaluadorSchema),
  cartaSolicitud: z
    .string()
    .nullable()
    .describe(
      "Borrador de carta formal a la entidad solicitando los soportes faltantes. null si no falta nada.",
    ),
});

export type SalidaEvaluador = z.infer<typeof salidaEvaluadorSchema>;

export type RiesgoSalida = SalidaEvaluador["riesgos"][number];
export type ResultadoSalida = SalidaEvaluador["resultados"][number];
