import { canalEntrevista } from "@/features/proyectos/entrevista";
import { entrevistar } from "@/features/proyectos/server/entrevistar";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { entrevistaSolicitada } from "../events";

export const entrevistarProyectoFn = inngest.createFunction(
  { id: "entrevistar-proyecto", triggers: [entrevistaSolicitada], retries: 1 },
  async ({ event, step }) => {
    const { usuarioId, ...turno } = event.data;
    const respuesta = await step.run("entrevistar", async () => {
      try {
        return await entrevistar(turno);
      } catch (error) {
        console.error("Falló la entrevista de proyecto", error);
        return null;
      } finally {
        await flushTelemetria();
      }
    });
    await step.run("responder", async () => {
      await inngest.realtime.publish(canalEntrevista(usuarioId, turno.id).resultado, { respuesta });
    });
  },
);
