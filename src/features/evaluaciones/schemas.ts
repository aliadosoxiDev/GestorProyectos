import { z } from "zod";

/** Decisión humana sobre una evaluación. */
export const revisionSchema = z.object({
  evaluacionId: z.uuid(),
  aprobada: z.boolean(),
  comentario: z.string().trim().max(5000).nullable(),
});

/** Salida estructurada del agente evaluador. */
export const salidaEvaluadorSchema = z.object({
  resumen: z
    .string()
    .describe("Resumen ejecutivo del estado del expediente, en 1 a 3 párrafos."),
  riesgos: z
    .array(z.string())
    .describe("Riesgos o debilidades que pueden afectar la viabilidad del proyecto."),
  resultados: z.array(
    z.object({
      codigo: z.string().describe("Código exacto del requisito evaluado."),
      veredicto: z.enum(["cumple", "parcial", "no_cumple", "no_aplica"]),
      justificacion: z
        .string()
        .describe("Por qué se asigna el veredicto, citando lo encontrado en los documentos."),
      documentosSoporte: z
        .array(z.string())
        .describe("Nombres exactos de los documentos del expediente que soportan el veredicto."),
      accionRequerida: z
        .string()
        .nullable()
        .describe("Qué debe aportar o corregir la entidad. null si cumple o no aplica."),
    }),
  ),
  cartaSolicitud: z
    .string()
    .nullable()
    .describe(
      "Borrador de carta formal a la entidad solicitando los soportes faltantes. null si no falta nada.",
    ),
});

export type SalidaEvaluador = z.infer<typeof salidaEvaluadorSchema>;
