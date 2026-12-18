import "server-only";
import { generateText, streamText, type ModelMessage, type Output } from "ai";
import { env } from "@/env";
import { presupuestoExpediente } from "@/lib/ai/models";

// La ventana que admite el worker no es una meta de consumo por ronda.
export async function presupuestoIdeacion() {
  const presupuesto = await presupuestoExpediente();
  if (env.IA_PROVEEDOR !== "local") return presupuesto;
  return { ...presupuesto, maxTokens: Math.min(presupuesto.maxTokens, 120_000), minimoSecundario: 100 };
}

type Opciones<T> = Pick<Parameters<typeof generateText>[0],
  "model" | "instructions" | "maxOutputTokens" | "reasoning" | "providerOptions" | "telemetry" | "temperature" | "seed"
> & { messages: ModelMessage[]; output: Output.Output<T> };

/** Recibe el flujo local desde el inicio, pero solo entrega el objeto completo y validado. */
export async function generarIdea<T>(opciones: Opciones<T>) {
  if (env.IA_PROVEEDOR !== "local") return generateText(opciones);
  const flujo = streamText({
    ...opciones,
    // Inngest ya reintenta el paso. Evita repetir tres veces la misma entrada.
    maxRetries: 0,
    timeout: { totalMs: 15 * 60_000, chunkMs: 300_000 },
  });
  const [finishReason, totalUsage] = await Promise.all([flujo.finishReason, flujo.totalUsage]);
  return { finishReason, totalUsage, output: await flujo.output };
}
