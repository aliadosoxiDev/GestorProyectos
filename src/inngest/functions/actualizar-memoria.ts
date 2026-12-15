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
  },
  async ({ event, step }) => {
    const { proyectoId, hiloId, mensajeId } = event.data;
    await step.run("resumir-turno", () => resumirTurno(proyectoId, hiloId, mensajeId));
  },
);
