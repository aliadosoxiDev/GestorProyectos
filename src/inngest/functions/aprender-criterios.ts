import { NonRetriableError } from "inngest";
import { cerrarPropuestaSinCambios } from "@/features/criterios/data/cerrar-propuesta-sin-cambios";
import { guardarPropuestaLista } from "@/features/criterios/data/guardar-propuesta-lista";
import { marcarPropuestaFallida } from "@/features/criterios/data/marcar-propuesta-fallida";
import { obtenerPropuesta } from "@/features/criterios/data/obtener-propuesta";
import { MINUTOS_PARA_LEER } from "@/features/criterios/domain/lectura";
import { aprenderDeEjemplo } from "@/features/criterios/server/aprender";
import { inngest } from "../client";
import { conDetencion } from "../con-detencion";
import { criteriosCancelados, criteriosSolicitados } from "../events";

/**
 * Hugo lee un proyecto aprobado de la biblioteca y propone los criterios de su
 * línea de inversión. La propuesta queda pendiente hasta que el equipo la
 * aprueba en /criterios. Las de una misma línea van de a una: cada propuesta
 * parte de la pendiente anterior.
 */
export const aprenderCriteriosFn = inngest.createFunction(
  {
    id: "aprender-criterios",
    triggers: [criteriosSolicitados],
    cancelOn: [{ event: criteriosCancelados, match: "data.propuestaId" }],
    retries: 2,
    concurrency: { key: "event.data.linea", limit: 1 },
    timeouts: { finish: `${MINUTOS_PARA_LEER}m` },
    onFailure: async ({ event, error }) => {
      const { propuestaId } = event.data.event.data as { propuestaId: string };
      await marcarPropuestaFallida(propuestaId, error.message);
    },
  },
  async ({ event, step }) => {
    const { propuestaId } = event.data;
    // Leer y guardar van en el mismo paso: la salida del modelo es grande y no debe quedar en Inngest.
    return step.run("leer-y-proponer", async () => {
      const salida = await conDetencion(
        async () => (await obtenerPropuesta(propuestaId))?.estado === "en_curso",
        (abortSignal) => aprenderDeEjemplo(propuestaId, abortSignal),
      );
      if (!salida) throw new NonRetriableError(`La propuesta ${propuestaId} ya no está en curso`);
      if (!salida.aporta) {
        await cerrarPropuestaSinCambios(propuestaId, salida.resumen || "El proyecto no agrega nada a los criterios vigentes.");
        return { aporta: false, modelo: salida.modelo };
      }
      await guardarPropuestaLista({ id: propuestaId, ...salida });
      return { aporta: true, modelo: salida.modelo };
    });
  },
);
