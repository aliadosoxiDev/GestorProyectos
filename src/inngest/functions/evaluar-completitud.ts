import { NonRetriableError } from "inngest";
import { consolidarCorridas, CORRIDAS_POR_EVALUACION } from "@/features/evaluaciones/domain/consolidar";
import { avanzarEvaluacion } from "@/features/evaluaciones/data/avanzar-evaluacion";
import { evaluacionSigue } from "@/features/evaluaciones/data/evaluacion-sigue";
import { guardarResultados } from "@/features/evaluaciones/data/guardar-resultados";
import { marcarEnCurso } from "@/features/evaluaciones/data/marcar-en-curso";
import { marcarFallida } from "@/features/evaluaciones/data/marcar-fallida";
import { ExpedienteCambiadoError, insumosConTextos } from "@/features/evaluaciones/server/textos-evaluacion";
import { registrarRevision } from "@/features/evaluaciones/data/registrar-revision";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { evaluarExpediente } from "@/features/evaluaciones/server/evaluar-expediente";
import { leerLote, planearLotes, verificarPlan } from "@/features/evaluaciones/server/lotes";
import { huellaEvaluacion } from "@/features/evaluaciones/server/huella";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { conDetencion } from "../con-detencion";
import { evaluacionCancelada, evaluacionRevisada, evaluacionSolicitada, formatosSolicitados } from "../events";

/** Lotes que se leen a la vez: los independientes no esperan uno tras otro, sin saturar al proveedor. */
const LOTES_EN_PARALELO = 5;

/** Errores que un reintento no arregla: fallan la evaluación de una vez, con su mensaje. */
const sinReintento = (err: unknown) =>
  err instanceof ExpedienteDemasiadoGrandeError || err instanceof ExpedienteCambiadoError ? new NonRetriableError(err.message) : err;

const suma = <T>(items: readonly T[], valor: (item: T) => number) => items.reduce((total, item) => total + valor(item), 0);

/**
 * Hito 1 del pipeline agéntico:
 *   expediente → agente evaluador (3 corridas, gana la mayoría) → resultados
 *   por requisito → revisión humana.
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
    cancelOn: [{ event: evaluacionCancelada, match: "data.evaluacionId" }],
    retries: 2,
    // Una evaluación a la vez por proyecto.
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { evaluacionId } = event.data.event.data as { evaluacionId: string };
      await marcarFallida({ evaluacionId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { evaluacionId, proyectoId } = event.data;

    const yaNoCorre = () => new NonRetriableError(`La evaluación ${evaluacionId} ya no está en proceso`);
    /** Cada paso con IA deja constancia de que la corrida avanza y se corta si el equipo la detiene. */
    const vigilada = async <T>(trabajo: (abortSignal: AbortSignal) => Promise<T>) => {
      await avanzarEvaluacion(evaluacionId);
      return conDetencion(() => evaluacionSigue(evaluacionId), trabajo);
    };

    await step.run("marcar-en-curso", async () => {
      if (!(await marcarEnCurso({ evaluacionId, proyectoId }))) throw yaNoCorre();
    });

    // Cada lote se lee una sola vez. Las tres corridas votan sobre las mismas evidencias.
    const plan = await step.run("preparar-lotes", () => vigilada(() => planearLotes(proyectoId)));
    const lecturas: Awaited<ReturnType<typeof leerLote>>[] = [];
    if (plan) {
      for (let desde = 0; desde < plan.lotes.length; desde += LOTES_EN_PARALELO) {
        const tanda = plan.lotes.slice(desde, desde + LOTES_EN_PARALELO);
        lecturas.push(...(await Promise.all(tanda.map((lote, i) =>
          step.run(`leer-lote-${desde + i}`, async () => {
            try {
              return await vigilada((abortSignal) => leerLote(proyectoId, plan, lote, abortSignal));
            } catch (err) {
              throw sinReintento(err);
            } finally {
              await flushTelemetria();
            }
          }),
        ))));
      }
    }
    const lectura = plan ? { plan, hallazgos: lecturas.flatMap((l) => l.hallazgos) } : undefined;

    // Los binarios se descargan y se usan dentro del mismo paso: la salida de
    // un paso queda guardada en Inngest y debe ser pequeña.
    const corrida = (numero: number) =>
      step.run(`evaluar-expediente-${numero}`, async () => {
        try {
          const insumos = await insumosConTextos(proyectoId);
          if (!insumos) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
          if (insumos.requisitos.length === 0) {
            const { modalidad, opcion, fase } = insumos.proyecto;
            throw new NonRetriableError(`No hay requisitos cargados para ${modalidad}, ${opcion}, ${fase}`);
          }
          if (insumos.documentos.length === 0) throw new NonRetriableError("El proyecto no tiene documentos");

          if (plan) await verificarPlan(insumos, plan);
          const resultado = await vigilada((abortSignal) => evaluarExpediente({ ...insumos, corrida: numero, lectura, abortSignal }));
          // La huella y las versiones leídas salen de los mismos insumos que leyó la primera corrida.
          return {
            ...resultado,
            huella: numero === 1 ? plan?.huella ?? await huellaEvaluacion(insumos) : null,
            versiones: numero === 1 ? insumos.documentos.map((d, i) => ({ versionId: d.versionId, nombre: d.nombre, cobertura: resultado.cobertura[i] })) : [],
          };
        } catch (err) {
          throw sinReintento(err);
        } finally {
          await flushTelemetria();
        }
      });

    // Varias corridas y gana la mayoría por requisito (ver `consolidarCorridas`).
    // La primera escribe el caché de prompts y las demás lo leen en paralelo.
    const primera = await corrida(1);
    const resto = await Promise.all(
      Array.from({ length: CORRIDAS_POR_EVALUACION - 1 }, (_, i) => corrida(i + 2)),
    );
    const corridas = [primera, ...resto];

    const consumos = [...lecturas, ...corridas].map((c) => c.usage);
    await step.run("guardar-resultados", async () => {
      const guardados = await guardarResultados({
        evaluacionId,
        proyectoId,
        salida: consolidarCorridas(corridas.map((c) => c.salida), primera.preguntas),
        modelo: primera.modelo,
        huella: primera.huella,
        versiones: primera.versiones,
        omitidos: primera.omitidos,
        referenciaOmitida: primera.referenciaOmitida,
        usage: {
          entrada: suma(consumos, (c) => c.entrada),
          salida: suma(consumos, (c) => c.salida),
          cacheLectura: suma(consumos, (c) => c.cacheLectura),
          cacheEscritura: suma(consumos, (c) => c.cacheEscritura),
        },
      });
      if (!guardados) throw yaNoCorre();
    });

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
      // Ya en Formulación, Hugo llena la plantilla MGA.
      if (revision.data.aprobada) await step.sendEvent("llenar-formatos", formatosSolicitados.create({ proyectoId }));
    }

    return { evaluacionId, revisada: Boolean(revision) };
  },
);
