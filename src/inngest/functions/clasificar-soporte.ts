import { clasificarSoporte } from "@/features/expediente/server/clasificar-soporte";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { clasificacionSolicitada } from "../events";

export const clasificarSoporteFn = inngest.createFunction(
  {
    id: "clasificar-soporte",
    triggers: [clasificacionSolicitada],
    retries: 2,
    concurrency: [{ limit: 3 }, { key: "event.data.versionId", limit: 1 }],
  },
  async ({ event, step }) => step.run("clasificar", async () => {
    try {
      await clasificarSoporte(event.data.versionId);
    } finally {
      await flushTelemetria();
    }
  }),
);
