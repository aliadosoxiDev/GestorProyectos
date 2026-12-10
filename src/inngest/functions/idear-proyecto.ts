import { NonRetriableError } from "inngest";
import type { PerfilIdea, ValidacionIdea } from "@/db/schema";
import { avanzarIdeacion } from "@/features/ideacion/data/avanzar-ideacion";
import { guardarPreguntasIdea } from "@/features/ideacion/data/guardar-preguntas-idea";
import { guardarIdea, type ConsumoIdeacion } from "@/features/ideacion/data/guardar-idea";
import { marcarIdeacionFallida } from "@/features/ideacion/data/marcar-ideacion-fallida";
import { obtenerInsumosIdeacion } from "@/features/ideacion/data/obtener-insumos-ideacion";
import { validarPerfil } from "@/features/ideacion/server/agente-validador";
import { idearConDocumentos } from "@/features/ideacion/server/idear";
import { investigarTerritorio } from "@/features/ideacion/server/investigar";
import { MAX_RONDAS, textoObservaciones } from "@/features/ideacion/validacion";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { ideacionCancelada, ideacionRespondida, ideacionSolicitada } from "../events";

/** Cuánto espera Hugo las respuestas del equipo antes de dar la ideación por vencida. */
const ESPERA_RESPUESTAS = "7d";

type Uso = Omit<ConsumoIdeacion, "busquedasWeb">;
type Idea = Awaited<ReturnType<typeof idearConDocumentos>>;
type Revision = Awaited<ReturnType<typeof validarPerfil>>;

/**
 * Agente de ideación con validador:
 *   investigación en internet → ideador (que puede preguntar al equipo y
 *   esperar sus respuestas) → validador → (si no pasa, el ideador corrige con
 *   sus observaciones, una vez) → revisión humana.
 *
 * Cada `step.run` es durable: si un paso falla, Inngest reintenta solo ese y
 * no vuelve a pagar las búsquedas ni las rondas ya hechas. La revisión humana
 * no espera aquí: la registra la Server Action, y pedir ajustes lanza otra
 * ideación basada en esta.
 */
export const idearProyectoFn = inngest.createFunction(
  {
    id: "idear-proyecto",
    triggers: [ideacionSolicitada],
    cancelOn: [{ event: ideacionCancelada, match: "data.ideacionId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { ideacionId } = event.data.event.data as { ideacionId: string };
      await marcarIdeacionFallida({ ideacionId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { ideacionId } = event.data;

    // Si la ideación ya no está trabajando (se canceló o se dio por vencida), la corrida para.
    const avanzar = async (valores: Omit<Parameters<typeof avanzarIdeacion>[0], "ideacionId">) => {
      if (!(await avanzarIdeacion({ ideacionId, ...valores }))) {
        throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
      }
    };

    const insumos = async () => {
      const datos = await obtenerInsumosIdeacion(ideacionId);
      if (!datos) throw new NonRetriableError(`La ideación ${ideacionId} o su proyecto no existen`);
      return datos;
    };

    const investigacion = await step.run("investigar", async () => {
      await avanzar({ estado: "investigando" });
      const { proyecto, documentos, indicaciones } = await insumos();
      try {
        const resultado = await investigarTerritorio(proyecto, { indicaciones, documentos: documentos.map((d) => d.nombre) });
        await avanzar({ estado: "ideando", investigacion: resultado?.informe || null });
        return resultado;
      } finally {
        await flushTelemetria();
      }
    });

    const usos: Uso[] = investigacion ? [investigacion.usage] : [];

    /** Una propuesta del ideador. Solo la primera puede traer preguntas en vez del perfil. */
    const idear = (id: string, numero: number, observaciones: string | null) =>
      step.run(id, async (): Promise<Idea> => {
        await avanzar({ estado: "ideando", rondas: numero });
        const { proyecto, documentos, indicaciones, anterior, respuestas, yaPregunto } = await insumos();
        try {
          return await idearConDocumentos({
            proyecto,
            documentos,
            investigacion,
            indicaciones,
            anterior,
            observaciones,
            respuestas,
            puedePreguntar: numero === 1 && !yaPregunto,
            ronda: numero,
          });
        } catch (err) {
          if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
          throw err;
        } finally {
          await flushTelemetria();
        }
      });

    let idea: Idea = await idear("idear-1", 1, null);

    // Hugo tiene dudas que cambian el perfil: la función se pausa (sin consumir
    // cómputo) hasta que el equipo responda. La Server Action guarda las
    // respuestas y manda el evento.
    if (idea.preguntas.length > 0) {
      usos.push(idea.usage);
      const preguntas = idea.preguntas;
      await step.run("guardar-preguntas", async () => {
        if (!(await guardarPreguntasIdea({ ideacionId, preguntas }))) {
          throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
        }
      });
      const respondida = await step.waitForEvent("esperar-respuestas", {
        event: ideacionRespondida,
        timeout: ESPERA_RESPUESTAS,
        match: "data.ideacionId",
      });
      if (!respondida) {
        await step.run("vencer-preguntas", () =>
          marcarIdeacionFallida({
            ideacionId,
            error: "Nadie respondió las preguntas de Hugo en 7 días. Vuelve a idear cuando tengas las respuestas.",
          }),
        );
        return { ideacionId, rondas: 0, pasa: false };
      }
      idea = await idear("idear-1-con-respuestas", 1, null);
    }

    let validacion: ValidacionIdea | null = null;
    let ronda = 1;

    for (;;) {
      const numero = ronda;
      const propuesta = idea;
      if (!propuesta.perfil) throw new Error("El ideador volvió a preguntar en vez de proponer el perfil");

      const revision: Revision = await step.run(`validar-${numero}`, async (): Promise<Revision> => {
        await avanzar({ estado: "validando" });
        const { proyecto, documentos, respuestas } = await insumos();
        try {
          return await validarPerfil({
            proyecto,
            perfil: propuesta.perfil!,
            investigacion,
            documentos: documentos.map((d) => d.nombre),
            respuestas,
            ronda: numero,
          });
        } finally {
          await flushTelemetria();
        }
      });

      validacion = revision.validacion;
      usos.push(propuesta.usage, revision.usage);
      if (validacion.pasa || ronda >= MAX_RONDAS) break;

      ronda++;
      idea = await idear(`idear-${ronda}`, ronda, textoObservaciones(validacion));
    }

    const perfil: PerfilIdea | null = idea.perfil;
    const { modelo, omitidos } = idea;

    if (!perfil || !validacion) throw new Error("La ideación terminó sin perfil");
    const suma = (campo: keyof Uso) => usos.reduce((total, u) => total + u[campo], 0);

    await step.run("guardar-idea", async () => {
      const guardada = await guardarIdea({
        ideacionId,
        perfil: perfil!,
        validacion: validacion!,
        rondas: ronda,
        modelo,
        omitidos,
        consumo: {
          entrada: suma("entrada"),
          salida: suma("salida"),
          cacheLectura: suma("cacheLectura"),
          cacheEscritura: suma("cacheEscritura"),
          busquedasWeb: investigacion?.busquedas ?? 0,
        },
      });
      if (!guardada) throw new NonRetriableError(`La ideación ${ideacionId} ya no está en proceso`);
    });

    return { ideacionId, rondas: ronda, pasa: validacion.pasa };
  },
);
