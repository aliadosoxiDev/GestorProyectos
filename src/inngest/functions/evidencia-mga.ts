import { revisarVersion, sugerirEvidencia } from "@/features/mga/server/capturar-evidencia";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { datosProyectoCambiados, evidenciaSolicitada } from "../events";

export const evidenciaMgaFn = inngest.createFunction({
  id: "evidencia-mga", triggers: [evidenciaSolicitada], retries: 3,
  concurrency: [{ limit: 3 }, { key: "event.data.versionId", limit: 1 }],
}, async ({ event, step }) => {
  const { versionId } = event.data;
  const resultado = await step.run("migrar-citas", () => revisarVersion(versionId));
  if (!resultado) return;
  if (resultado.cambio) await step.sendEvent("actualizar", datosProyectoCambiados.create({ proyectoId: resultado.proyectoId }));
  await step.run("sugerir", async () => {
    try {
      await sugerirEvidencia(versionId);
    } finally {
      await flushTelemetria();
    }
  });
});
