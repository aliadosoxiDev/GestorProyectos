import { NonRetriableError } from "inngest";
import { certificadosSiguen, planSigue } from "@/features/certificados/data/corrida-sigue";
import { listarPorRedactar } from "@/features/certificados/data/listar-por-redactar";
import { marcarCertificados } from "@/features/certificados/data/marcar-certificados";
import { marcarPlanCertificados } from "@/features/certificados/data/marcar-plan-certificados";
import { obtenerInsumosCertificados } from "@/features/certificados/data/obtener-insumos-certificados";
import { tipoCertificado } from "@/features/certificados/domain/catalogo";
import { PaqueteDesactualizadoError } from "@/features/certificados/domain/ficha-maestra";
import { buscarCruces } from "@/features/certificados/server/agente-cruces";
import { guardarPropuesta, proponerPaquete, type CrucesDelPlan } from "@/features/certificados/server/planificar-certificados";
import type { LecturaCertificado } from "@/features/certificados/server/agente-certificador";
import { escribirYGuardarCertificado, leerTipoCertificado } from "@/features/certificados/server/redactar-certificado";
import { revisarPaquete } from "@/features/certificados/server/revisar-paquete";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { conDetencion } from "../con-detencion";
import { certificadosCancelados, certificadosSolicitados, certificadosTipoSolicitado, documentoRegistrado, revisionCertificadosSolicitada } from "../events";

const mensajeDe = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * El paquete de certificados que firma la entidad territorial, redactado por
 * Hugo con el expediente sin depender de la etapa. Con `planificar`, Hugo
 * primero define el anexo compartido y propone los documentos que dependen
 * del expediente. En otro paso une con el anexo lo que dicen los demás libros. Después cada tipo se redacta en su propia función, a la vez:
 * si uno falla no tumba a los demás.
 */
export const redactarCertificadosFn = inngest.createFunction(
  {
    id: "redactar-certificados",
    triggers: [certificadosSolicitados],
    cancelOn: [{ event: certificadosCancelados, match: "data.proyectoId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
  },
  async ({ event, step }) => {
    const { proyectoId, planificar } = event.data;

    if (planificar) {
      const insumosDelPlan = async () => {
        const insumos = await obtenerInsumosCertificados({ proyectoId });
        if (!insumos) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
        return insumos;
      };
      const preparar = async () => {
        const { hugo, marca } = await step.run("planificar", async () => {
          const corrida = await marcarPlanCertificados({ proyectoId, estado: "redactando" });
          if (!corrida) throw new NonRetriableError("La preparación del paquete se detuvo");
          const insumos = await insumosDelPlan();
          try {
            const hugo = await conDetencion(
              () => planSigue({ proyectoId, corrida }),
              (abortSignal) => proponerPaquete(insumos, abortSignal),
            );
            return { hugo, marca: corrida };
          } finally {
            await flushTelemetria();
          }
        });
        const corrida = new Date(marca);
        const { anexo } = hugo;
        const sinCruces: CrucesDelPlan = { fuentes: [], usage: { entrada: 0, salida: 0 } };
        // Un paso aparte, con su propio tiempo: si no termina, la propuesta sale sin el cruce y lo avisa.
        const cruces: CrucesDelPlan = anexo
          ? await step
              .run("cruzar-anexo", async () => {
                const insumos = await insumosDelPlan();
                try {
                  return await conDetencion(
                    () => planSigue({ proyectoId, corrida }),
                    (abortSignal) => buscarCruces({ insumos, anexo, abortSignal }),
                  );
                } finally {
                  await flushTelemetria();
                }
              })
              .catch(() => ({ ...sinCruces, fallo: true }))
          : sinCruces;
        return step.run("guardar-propuesta", async () => guardarPropuesta(await insumosDelPlan(), { hugo, cruces, corrida }));
      };
      const plan = await preparar()
        // La redacción espera la aprobación de la ficha y de los documentos.
        .catch(async (err: unknown) => {
          await step.run("plan-fallido", () => marcarPlanCertificados({ proyectoId, estado: "fallido", error: mensajeDe(err) }));
          return null;
        });
      if (plan?.versiones.length) {
        await step.sendEvent("extraer-anexo", plan.versiones.map((versionId) => documentoRegistrado.create({ versionId })));
      }
      return { proyectoId, preparado: !!plan };
    }

    const tipos = await step.run("por-redactar", () => listarPorRedactar(proyectoId));

    const porTipo = new Map<string, string[]>();
    for (const f of tipos) if (event.data.ids.includes(f.id)) porTipo.set(f.tipo, [...(porTipo.get(f.tipo) ?? []), f.id]);
    if (porTipo.size > 0) {
      await step.sendEvent(
        "redactar-tipos",
        [...porTipo].map(([tipo, idsTipo]) => certificadosTipoSolicitado.create({ proyectoId, tipo, ids: idsTipo })),
      );
    }
    return { proyectoId, tipos: Object.fromEntries([...porTipo].map(([t, i]) => [t, i.length])) };
  },
);

/**
 * Los documentos de un tipo: Hugo lee una vez el expediente (los doce
 * alcaldes comparten la lectura) y escribe cada documento en un paso propio,
 * con la lectura en caché. Si un documento agota sus reintentos queda
 * fallido sin detener a los demás.
 */
export const redactarCertificadosTipoFn = inngest.createFunction(
  {
    id: "redactar-certificados-tipo",
    triggers: [certificadosTipoSolicitado],
    cancelOn: [{ event: certificadosCancelados, match: "data.proyectoId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 3 },
  },
  async ({ event, step }) => {
    const { proyectoId, tipo: idTipo, ids } = event.data;
    const tipo = tipoCertificado(idTipo);
    if (!tipo) {
      await step.run("tipo-desconocido", () => marcarCertificados({ proyectoId, ids, estado: "fallido", error: `No existe el documento ${idTipo}` }));
      return { proyectoId, listos: 0, fallidos: ids.length };
    }

    const insumosDe = async () => {
      const insumos = await obtenerInsumosCertificados({ proyectoId, ids }).catch((err: unknown) => {
        throw err instanceof PaqueteDesactualizadoError ? new NonRetriableError(err.message) : err;
      });
      if (!insumos) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
      return insumos;
    };

    // Un paso aparte: el momento identifica la corrida en todos los que siguen.
    const marca = await step.run("marcar-redactando", () => marcarCertificados({ proyectoId, ids, estado: "redactando" }));
    if (!marca) return { proyectoId, listos: 0, fallidos: 0, detenidos: ids.length };
    const corrida = new Date(marca);
    /** Corta la llamada al modelo si el equipo detiene la redacción de estos documentos. */
    const vigilada = <T>(deEstos: readonly string[], trabajo: (abortSignal: AbortSignal) => Promise<T>) =>
      conDetencion(() => certificadosSiguen({ proyectoId, ids: deEstos, corrida }), trabajo);

    const lectura = await step
      .run("leer", async () => {
        try {
          const insumos = await insumosDe();
          return await vigilada(ids, (abortSignal) => leerTipoCertificado({ insumos, tipo, abortSignal }));
        } finally {
          await flushTelemetria();
        }
      })
      .catch(async (err: unknown) => {
        await step.run("lectura-fallida", () => marcarCertificados({ proyectoId, ids, estado: "fallido", error: mensajeDe(err) }));
        return null;
      });
    if (!lectura) return { proyectoId, listos: 0, fallidos: ids.length };

    const resultados = await Promise.all(
      ids.map((id) =>
        step
          .run(`escribir-${id}`, async () => {
            try {
              // La lectura vuelve del paso como JSON: los mensajes del SDK son JSON, así que llegan iguales.
              const insumos = await insumosDe();
              return await vigilada([id], (abortSignal) =>
                escribirYGuardarCertificado({ insumos, tipo, id, lectura: lectura as unknown as LecturaCertificado, corrida, abortSignal }),
              );
            } finally {
              await flushTelemetria();
            }
          })
          .catch(async (err: unknown) => {
            await step.run(`fallo-${id}`, () => marcarCertificados({ proyectoId, ids: [id], estado: "fallido", error: mensajeDe(err) }));
            return null;
          }),
      ),
    );

    await step.sendEvent("revisar-paquete", revisionCertificadosSolicitada.create({ proyectoId }));
    const versiones = resultados.flatMap((r) => r?.versiones ?? []);
    // El texto se extrae como el de cualquier subida, para que el chat y el evaluador lean los documentos.
    if (versiones.length > 0) {
      await step.sendEvent("extraer-textos", versiones.map((versionId) => documentoRegistrado.create({ versionId })));
    }
    return { proyectoId, listos: resultados.filter(Boolean).length, fallidos: resultados.filter((r) => !r).length };
  },
);

/** Cada tipo avisa al terminar. Solo el primero que encuentre el paquete completo lo revisa. */
export const revisarCertificadosFn = inngest.createFunction(
  {
    id: "revisar-certificados",
    triggers: [revisionCertificadosSolicitada],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
  },
  async ({ event, step }) => {
    const { proyectoId } = event.data;
    await step.run("revisar", async () => {
      try {
        await revisarPaquete(proyectoId);
      } finally {
        await flushTelemetria();
      }
    }).catch(() => step.run("revision-fallida", () => revisarPaquete(proyectoId, true)));
  },
);
