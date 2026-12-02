import { OpenTelemetry } from "@ai-sdk/otel";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { registerTelemetry } from "ai";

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

  new NodeTracerProvider({ spanProcessors: [langfuseSpanProcessor] }).register();
  registerTelemetry(new OpenTelemetry());
}

/** Envía los spans pendientes. Llamar al final de cada paso de Inngest. */
export async function flushTelemetria() {
  await langfuseSpanProcessor?.forceFlush();
}
