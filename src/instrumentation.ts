export async function register() {
  // OpenTelemetry solo funciona en el runtime de Node.js.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registrarTelemetria } = await import("@/lib/telemetria/langfuse");
    registrarTelemetria();
  }
}
