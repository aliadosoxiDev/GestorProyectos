import { and, asc, eq } from "drizzle-orm";
import { NonRetriableError } from "inngest";
import { db } from "@/db";
import { documentos, evaluaciones, proyectos, requisitos, resultadosRequisito } from "@/db/schema";
import { env } from "@/env";
import {
  evaluarCompletitud,
  ExpedienteDemasiadoGrandeError,
} from "@/features/evaluaciones/agente-evaluador";
import { createAdminClient } from "@/lib/supabase/admin";
import { flushTelemetria } from "@/lib/telemetry";
import { inngest } from "../client";
import { evaluacionRevisada, evaluacionSolicitada } from "../events";

/**
 * Hito 1 del pipeline agéntico:
 *   expediente → agente evaluador → resultados por requisito → revisión humana.
 *
 * Cada `step.run` es durable: si algo falla, Inngest reintenta solo ese paso
 * y no vuelve a pagar las llamadas al modelo de los pasos ya completados.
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
      await db
        .update(evaluaciones)
        .set({ estado: "fallida", error: error.message, finalizadaEn: new Date() })
        .where(eq(evaluaciones.id, evaluacionId));
      await db.update(proyectos).set({ estado: "borrador" }).where(eq(proyectos.id, proyectoId));
    },
  },
  async ({ event, step }) => {
    const { evaluacionId, proyectoId } = event.data;

    await step.run("marcar-en-curso", async () => {
      await db.update(evaluaciones).set({ estado: "en_curso" }).where(eq(evaluaciones.id, evaluacionId));
      await db.update(proyectos).set({ estado: "en_evaluacion" }).where(eq(proyectos.id, proyectoId));
    });

    // Los binarios se descargan y se usan dentro del mismo paso: la salida de
    // un paso queda guardada en Inngest y debe ser pequeña.
    const evaluacion = await step.run("evaluar-expediente", async () => {
      const proyecto = await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) });
      if (!proyecto) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);

      const [catalogo, docs] = await Promise.all([
        db.query.requisitos.findMany({
          where: and(eq(requisitos.modalidad, proyecto.modalidad), eq(requisitos.activo, true)),
          orderBy: [asc(requisitos.orden), asc(requisitos.codigo)],
        }),
        db.query.documentos.findMany({
          where: eq(documentos.proyectoId, proyectoId),
          orderBy: [asc(documentos.createdAt)],
        }),
      ]);

      if (catalogo.length === 0) {
        throw new NonRetriableError(`No hay requisitos cargados para la modalidad ${proyecto.modalidad}`);
      }
      if (docs.length === 0) throw new NonRetriableError("El proyecto no tiene documentos");

      const storage = createAdminClient().storage.from(env.SUPABASE_STORAGE_BUCKET);
      const contenidos = await Promise.all(
        docs.map(async (d) => {
          const { data, error } = await storage.download(d.storagePath);
          if (error) throw new Error(`No se pudo descargar ${d.nombre}: ${error.message}`);
          return { nombre: d.nombre, mimeType: d.mimeType, contenido: new Uint8Array(await data.arrayBuffer()) };
        }),
      );

      try {
        const resultado = await evaluarCompletitud({ proyecto, requisitos: catalogo, documentos: contenidos });
        if (resultado.finishReason !== "stop") {
          throw new Error(`El modelo terminó con finishReason=${resultado.finishReason}`);
        }
        return resultado;
      } catch (err) {
        if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
        throw err;
      } finally {
        await flushTelemetria();
      }
    });

    await step.run("guardar-resultados", async () => {
      const proyecto = await db.query.proyectos.findFirst({
        where: eq(proyectos.id, proyectoId),
        columns: { modalidad: true },
      });
      if (!proyecto) throw new NonRetriableError(`Proyecto ${proyectoId} no existe`);
      const catalogo = await db.query.requisitos.findMany({
        columns: { id: true, codigo: true },
        where: and(eq(requisitos.modalidad, proyecto.modalidad), eq(requisitos.activo, true)),
      });
      const idPorCodigo = new Map(catalogo.map((r) => [r.codigo, r.id]));
      const { salida, usage, modelo } = evaluacion;

      const filas = salida.resultados.flatMap((r) => {
        const requisitoId = idPorCodigo.get(r.codigo);
        // El modelo podría devolver un código inexistente: se descarta.
        return requisitoId
          ? [
              {
                evaluacionId,
                requisitoId,
                veredicto: r.veredicto,
                justificacion: r.justificacion,
                documentosSoporte: r.documentosSoporte,
                accionRequerida: r.accionRequerida,
              },
            ]
          : [];
      });

      await db.transaction(async (tx) => {
        // Idempotente ante reintentos del paso.
        await tx.delete(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacionId));
        if (filas.length > 0) await tx.insert(resultadosRequisito).values(filas);
        await tx
          .update(evaluaciones)
          .set({
            estado: "esperando_revision",
            modelo,
            resumen: salida.resumen,
            riesgos: salida.riesgos,
            cartaSolicitud: salida.cartaSolicitud,
            tokensEntrada: usage.entrada,
            tokensSalida: usage.salida,
            tokensCacheLectura: usage.cacheLectura,
            tokensCacheEscritura: usage.cacheEscritura,
          })
          .where(eq(evaluaciones.id, evaluacionId));
        await tx.update(proyectos).set({ estado: "en_revision" }).where(eq(proyectos.id, proyectoId));
      });
    });

    // Human-in-the-loop: el flujo se pausa (sin consumir cómputo) hasta que
    // alguien del equipo apruebe o rechace la evaluación.
    const revision = await step.waitForEvent("esperar-revision-humana", {
      event: evaluacionRevisada,
      timeout: "30d",
      match: "data.evaluacionId",
    });

    await step.run("registrar-revision", async () => {
      if (!revision) return; // Expiró sin revisión: queda en "esperando_revision".
      const { aprobada, comentario, revisorId } = revision.data;
      await db
        .update(evaluaciones)
        .set({
          estado: aprobada ? "aprobada" : "rechazada",
          revisadaPor: revisorId,
          revisadaEn: new Date(),
          comentarioRevision: comentario,
          finalizadaEn: new Date(),
        })
        .where(eq(evaluaciones.id, evaluacionId));
      // Aprobada → siguiente hito (formulación). Rechazada → vuelve a borrador.
      await db
        .update(proyectos)
        .set({ estado: aprobada ? "en_formulacion" : "borrador" })
        .where(eq(proyectos.id, proyectoId));
    });

    return { evaluacionId, revisada: Boolean(revision) };
  },
);
