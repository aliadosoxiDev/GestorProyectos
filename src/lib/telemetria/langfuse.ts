import "server-only";
import { OpenTelemetry } from "@ai-sdk/otel";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { registerTelemetry } from "ai";

import { conservaContenido, sinContenido } from "@/lib/telemetria/sin-contenido";

const langfuseActivo = Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);

/**
 * Procesador de spans hacia Langfuse. `immediate` porque en serverless la
 * instancia se congela al terminar la respuesta y se perderían los spans.
 */
export const langfuseSpanProcessor = langfuseActivo
  ? new LangfuseSpanProcessor({ exportMode: "immediate" })
  : null;

let registrado = false;

export function registrarTelemetria() {
  if (registrado || !langfuseSpanProcessor) return;
  registrado = true;

  // Un Langfuse en esta máquina recibe prompts, documentos y respuestas. A uno
  // remoto le llega solo la medición (modelo, tokens, tiempos y errores), salvo
  // que `LANGFUSE_CONTENIDO=true` lo habilite a propósito.
  const conservarContenido = conservaContenido(process.env.LANGFUSE_BASE_URL, process.env.LANGFUSE_CONTENIDO);
  new NodeTracerProvider({
    spanProcessors: [sinContenido(langfuseSpanProcessor, conservarContenido)],
  }).register();
  registerTelemetry(new OpenTelemetry());
}

/** Envía los spans pendientes. Llamar al final de cada paso de Inngest. */
export async function flushTelemetria() {
  await langfuseSpanProcessor?.forceFlush();
}
