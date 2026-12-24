import { marcarFalloMemoria } from "@/features/conversaciones/data/marcar-fallo-memoria";
import { resumirTurno } from "@/features/conversaciones/server/resumir-turno";
import { inngest } from "../client";
import { turnoGuardado } from "../events";

export const actualizarMemoriaFn = inngest.createFunction(
  {
    id: "actualizar-memoria",
    triggers: [turnoGuardado],
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    idempotency: "event.data.mensajeId",
    retries: 1,
    onFailure: async ({ event }) => {
      const { proyectoId } = event.data.event.data as { proyectoId: string };
      await marcarFalloMemoria(proyectoId);
    },
  },
  async ({ event, step }) => {
    const { proyectoId, hiloId, mensajeId } = event.data;
    await step.run("resumir-turno", () => resumirTurno(proyectoId, hiloId, mensajeId));
  },
);
