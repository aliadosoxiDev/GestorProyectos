import { proyectosSinNombreCorto } from "@/features/proyectos/data/proyectos-sin-nombre-corto";
import { proponerNombreCorto } from "@/features/proyectos/server/proponer-nombre-corto";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { nombreCortoSolicitado } from "../events";

const MAX_POR_CORRIDA = 20;

/**
 * Le pone nombre corto a los proyectos que no lo tienen. Corre al crear un
 * proyecto o al vaciar el campo, y cada hora para los anteriores a este dato y
 * los que fallaron. Uno que falla no detiene a los demás.
 */
export const proponerNombresCortosFn = inngest.createFunction(
  {
    id: "proponer-nombres-cortos",
    triggers: [nombreCortoSolicitado, { cron: "TZ=America/Bogota 30 * * * *" }],
    retries: 2,
    concurrency: 1,
  },
  async ({ step }) => {
    const pendientes = await step.run("listar-pendientes", () => proyectosSinNombreCorto(MAX_POR_CORRIDA));
    let guardados = 0;
    for (const proyecto of pendientes) {
      const guardado = await step
        .run(`proponer-${proyecto.id}`, async () => {
          try {
            return await proponerNombreCorto(proyecto);
          } finally {
            await flushTelemetria();
          }
        })
        .catch(() => false);
      if (guardado) guardados++;
    }
    return { pendientes: pendientes.length, guardados };
  },
);
