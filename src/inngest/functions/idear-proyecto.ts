import { NonRetriableError } from "inngest";
import type { PerfilIdea, ValidacionIdea } from "@/db/schema";
import { avanzarIdeacion } from "@/features/ideacion/data/avanzar-ideacion";
import { guardarIdea, type ConsumoIdeacion } from "@/features/ideacion/data/guardar-idea";
import { marcarIdeacionFallida } from "@/features/ideacion/data/marcar-ideacion-fallida";
import { obtenerInsumosIdeacion } from "@/features/ideacion/data/obtener-insumos-ideacion";
import { validarPerfil } from "@/features/ideacion/server/agente-validador";
import { idearConDocumentos } from "@/features/ideacion/server/idear";
import { investigarTerritorio } from "@/features/ideacion/server/investigar";
import { MAX_RONDAS, textoObservaciones } from "@/features/ideacion/validacion";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";
import { flushTelemetria } from "@/lib/telemetry";
import { inngest } from "../client";
import { ideacionSolicitada } from "../events";

type Uso = Omit<ConsumoIdeacion, "busquedasWeb">;
type Idea = Awaited<ReturnType<typeof idearConDocumentos>>;
type Revision = Awaited<ReturnType<typeof validarPerfil>>;

/**
 * Agente de ideación con validador:
 *   investigación en internet → ideador → validador → (si no pasa, el ideador
 *   corrige con sus observaciones, una vez) → revisión humana.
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
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { ideacionId } = event.data.event.data as { ideacionId: string };
      await marcarIdeacionFallida({ ideacionId, error: error.message });
    },
  },
  async ({ event, step }) => {
    const { ideacionId } = event.data;

    const insumos = async () => {
      const datos = await obtenerInsumosIdeacion(ideacionId);
      if (!datos) throw new NonRetriableError(`La ideación ${ideacionId} o su proyecto no existen`);
      return datos;
    };

    const investigacion = await step.run("investigar", async () => {
      await avanzarIdeacion({ ideacionId, estado: "investigando" });
      const { proyecto, documentos, indicaciones } = await insumos();
      try {
        const resultado = await investigarTerritorio(proyecto, { indicaciones, documentos: documentos.map((d) => d.nombre) });
        await avanzarIdeacion({ ideacionId, estado: "ideando", investigacion: resultado?.informe ?? null });
        return resultado;
      } finally {
        await flushTelemetria();
      }
    });

    const usos: Uso[] = investigacion ? [investigacion.usage] : [];
    let perfil: PerfilIdea | null = null;
    let validacion: ValidacionIdea | null = null;
    let modelo = "";
    let omitidos: string[] = [];
    let ronda = 0;

    while (ronda < MAX_RONDAS && !validacion?.pasa) {
      ronda++;
      const numero = ronda;
      const observaciones: string | null = validacion ? textoObservaciones(validacion) : null;

      const idea: Idea = await step.run(`idear-${numero}`, async (): Promise<Idea> => {
        await avanzarIdeacion({ ideacionId, estado: "ideando", rondas: numero });
        const { proyecto, documentos, indicaciones, anterior } = await insumos();
        try {
          return await idearConDocumentos({ proyecto, documentos, investigacion, indicaciones, anterior, observaciones, ronda: numero });
        } catch (err) {
          if (err instanceof ExpedienteDemasiadoGrandeError) throw new NonRetriableError(err.message);
          throw err;
        } finally {
          await flushTelemetria();
        }
      });

      const revision: Revision = await step.run(`validar-${numero}`, async (): Promise<Revision> => {
        await avanzarIdeacion({ ideacionId, estado: "validando" });
        const { proyecto, documentos } = await insumos();
        try {
          return await validarPerfil({
            proyecto,
            perfil: idea.perfil,
            investigacion,
            documentos: documentos.map((d) => d.nombre),
            ronda: numero,
          });
        } finally {
          await flushTelemetria();
        }
      });

      perfil = idea.perfil;
      modelo = idea.modelo;
      omitidos = idea.omitidos;
      validacion = revision.validacion;
      usos.push(idea.usage, revision.usage);
    }

    if (!perfil || !validacion) throw new Error("La ideación terminó sin perfil");
    const suma = (campo: keyof Uso) => usos.reduce((total, u) => total + u[campo], 0);

    await step.run("guardar-idea", () =>
      guardarIdea({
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
      }),
    );

    return { ideacionId, rondas: ronda, pasa: validacion.pasa };
  },
);
