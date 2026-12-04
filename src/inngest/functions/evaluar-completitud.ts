import { NonRetriableError } from "inngest";
import { guardarResultados } from "@/features/evaluaciones/data/guardar-resultados";
import { marcarEnCurso } from "@/features/evaluaciones/data/marcar-en-curso";
import { marcarFallida } from "@/features/evaluaciones/data/marcar-fallida";
import { obtenerInsumos } from "@/features/evaluaciones/data/obtener-insumos";
import { registrarRevision } from "@/features/evaluaciones/data/registrar-revision";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { evaluarExpediente } from "@/features/evaluaciones/server/evaluar-expediente";
import { flushTelemetria } from "@/lib/telemetry";
import { inngest } from "../client";
import { evaluacionRevisada, evaluacionSolicitada } from "../events";

/**
 * Hito 1 del pipeline agéntico:
 *   expediente → agente evaluador → resultados por requisito → revisión humana.
 *
 * Cada `step.run` es durable: si algo falla, Inngest reintenta solo ese paso
 * y no vuelve a pagar las llamadas al modelo de los pasos ya completados.
 * Esta función solo orquesta: las consultas están en `features/evaluaciones/data`
 * y la IA en `features/evaluaciones/server`.
 */
export const evaluarCompletitudFn = inngest.createFunction(
  {
    id: "evaluar-completitud",
    triggers: [evaluacionSolicitada],
    retries: 2,
    // Una evaluación a la vez por proyecto.
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { evaluacionId, proyectoId } = event.data.event.data as {
        evaluacionId: string;
        proyectoId: string;
      };
      await marcarFallida({ evaluacionId, proyectoId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { evaluacionId, proyectoId } = event.data;

    await step.run("marcar-en-curso", () => marcarEnCurso({ evaluacionId, proyectoId }));

    // Los binarios se descargan y se usan dentro del mismo paso: la salida de
    // un paso queda guardada en Inngest y debe ser pequeña.
    const evaluacion = await step.run("evaluar-expediente", async () => {
      const insumos = await obtenerInsumos(proyectoId);
      if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
      if (insumos.requisitos.length === 0) {
        const { modalidad, opcion, fase } = insumos.proyecto;
        throw new NonRetriableError(`No hay requisitos cargados para ${modalidad}, ${opcion}, ${fase}`);
      }
      if (insumos.documentos.length === 0) throw new NonRetriableError("El proyecto no tiene documentos");

      try {
        return await evaluarExpediente(insumos);
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    });

    await step.run("guardar-resultados", () =>
      guardarResultados({
        evaluacionId,
        proyectoId,
        salida: evaluacion.salida,
        modelo: evaluacion.modelo,
        omitidos: evaluacion.omitidos,
        referenciaOmitida: evaluacion.referenciaOmitida,
        usage: evaluacion.usage,
      }),
    );

    // Human-in-the-loop: el flujo se pausa (sin consumir cómputo) hasta que
    // alguien del equipo apruebe o rechace la evaluación.
    const revision = await step.waitForEvent("esperar-revision-humana", {
      event: evaluacionRevisada,
      timeout: "30d",
      match: "data.evaluacionId",
    });

    // Expiró sin revisión: queda en "esperando_revision".
    if (revision) {
      await step.run("registrar-revision", () =>
        registrarRevision({
          evaluacionId,
          proyectoId,
          aprobada: revision.data.aprobada,
          comentario: revision.data.comentario,
          revisorId: revision.data.revisorId,
        }),
      );
    }

    return { evaluacionId, revisada: Boolean(revision) };
  },
);
