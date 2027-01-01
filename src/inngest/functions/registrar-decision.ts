import { eventType } from "inngest";
import { z } from "zod";
import { estadoEvaluacionDe } from "@/features/evaluaciones/data/esta-esperando-revision";
import { registrarRevision } from "@/features/evaluaciones/data/registrar-revision";
import { inngest } from "../client";
import { evaluacionRevisada, formatosSolicitados } from "../events";

/** Evento de despliegues anteriores: nadie nuevo lo envía, pero se recibe para no perder decisiones en vuelo. */
const evaluacionRevisadaAnterior = eventType("evaluacion/revisada", {
  schema: z.object({
    evaluacionId: z.uuid(),
    aprobada: z.boolean(),
    comentario: z.string().nullable(),
    revisorId: z.uuid(),
  }),
});

// Escucha el evento nuevo y el anterior para no perder decisiones enviadas durante el despliegue.
// La única garantía de una sola decisión es el UPDATE condicional en `registrarRevision`.
export const registrarDecisionFn = inngest.createFunction(
  { id: "registrar-decision", triggers: [evaluacionRevisada, evaluacionRevisadaAnterior] },
  async ({ event, step }) => {
    const proyectoId = await step.run("registrar-revision", async () => {
      const fila = await estadoEvaluacionDe(event.data.evaluacionId);
      if (!fila) return null;
      if (fila.estado === "esperando_revision") {
        const registrada = await registrarRevision({ ...event.data, proyectoId: fila.proyectoId });
        if (registrada) return fila.proyectoId;
        const actual = await estadoEvaluacionDe(event.data.evaluacionId);
        return event.data.aprobada && actual?.estado === "aprobada" ? actual.proyectoId : null;
      }
      // Si el paso se repite después de guardar la aprobación, sigue pidiendo formatos; el id fijo evita duplicarlos.
      return event.data.aprobada && fila.estado === "aprobada" ? fila.proyectoId : null;
    });
    if (proyectoId && event.data.aprobada) {
      await step.sendEvent("llenar-formatos", {
        ...formatosSolicitados.create({ proyectoId }),
        id: `formatos-evaluacion-${event.data.evaluacionId}`,
      });
    }
    return { proyectoId };
  },
);
