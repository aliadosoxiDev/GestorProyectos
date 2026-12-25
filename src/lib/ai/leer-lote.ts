import "server-only";
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import type { Esfuerzo } from "@/lib/esfuerzos";
import { muestreoDeterminista, opcionesAnthropic } from "./models";
import { validarSeleccion, type Segmento } from "./lotes";

const respuestaLote = z.object({
  segmentos: z.array(z.object({
    segmento: z.number().int().nonnegative(),
    evidencias: z.array(z.object({
      bloque: z.number().int().nonnegative(),
      codigo: z.string(),
    })).max(8),
  })),
});

/** La IA señala posiciones. Solo la aplicación puede reconstruir citas del texto original. */
export async function seleccionarEvidencias({
  lote, segmentos, catalogo, model, instructions, functionId, proyecto, esfuerzo, abortSignal,
}: {
  lote: Segmento[];
  segmentos: { segmento: number; nombre: string; bloques: { bloque: number; texto: string }[] }[];
  catalogo: { codigo: string; nombre: string }[];
  proyecto?: string;
  model: LanguageModel;
  instructions: string;
  functionId: string;
  /**
   * Razonamiento del lector. Señalar bloques es mecánico: sin esto el modelo
   * razona con su nivel por defecto, y en el worker local eso son minutos
   * de tokens que nadie lee por cada lote.
   */
  esfuerzo?: Esfuerzo;
  abortSignal?: AbortSignal;
}) {
  const { output, finishReason, totalUsage } = await generateText({
    model,
    instructions,
    prompt: JSON.stringify({ proyecto, catalogo, segmentos }),
    output: Output.object({ schema: respuestaLote }),
    maxOutputTokens: 12_000,
    abortSignal,
    ...(esfuerzo && { reasoning: esfuerzo, providerOptions: opcionesAnthropic({ effort: esfuerzo }) }),
    ...muestreoDeterminista(),
    telemetry: { functionId },
  });
  if (finishReason !== "stop") throw new Error("La lectura del lote terminó antes de completar los segmentos.");
  const { hallazgos, descartadas, sinRespuesta } = validarSeleccion(lote, output.segmentos, new Set(catalogo.map((r) => r.codigo)));
  if (descartadas || sinRespuesta) {
    console.warn(`leerLote: ${descartadas} evidencias descartadas y ${sinRespuesta} de ${lote.length} segmentos sin respuesta`);
  }
  return {
    hallazgos,
    usage: {
      entrada: totalUsage.inputTokens ?? 0,
      salida: totalUsage.outputTokens ?? 0,
      cacheLectura: totalUsage.inputTokenDetails?.cacheReadTokens ?? 0,
      cacheEscritura: totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0,
    },
  };
}
