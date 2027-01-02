import { borrarBorradorVencido, listarBorradoresVencidos } from "@/features/proyectos/server/limpiar-borradores";
import { limpiarAdjuntosSinEnviar } from "@/features/agentes/server/limpiar-adjuntos";
import { inngest } from "../client";

/**
 * Cada día (3:00 a. m. hora Colombia) borra de Storage los archivos que se
 * subieron para crear un proyecto que nunca se creó. Los que sí pasaron a un
 * proyecto ya no están en la carpeta de borradores. También borra los que se
 * adjuntaron en un chat para un mensaje que no se envió.
 */
export const limpiarBorradoresFn = inngest.createFunction(
  { id: "limpiar-borradores", triggers: [{ cron: "TZ=America/Bogota 0 3 * * *" }], retries: 2 },
  async ({ step }) => {
    const vencidos = await step.run("listar-vencidos", () => listarBorradoresVencidos());
    let archivos = 0;
    for (const carpeta of vencidos) {
      archivos += await step.run(`borrar-${carpeta}`, () => borrarBorradorVencido(carpeta));
    }
    const adjuntos = await step.run("adjuntos-sin-enviar", () => limpiarAdjuntosSinEnviar());
    return { borradores: vencidos.length, archivos, adjuntos };
  },
);
