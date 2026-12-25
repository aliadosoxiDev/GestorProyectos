import { NonRetriableError } from "inngest";
import { FORMATOS, type IdFormato } from "@/features/formatos/domain/catalogo";
import { encolarFormato } from "@/features/formatos/data/encolar-formato";
import { formatoSigue } from "@/features/formatos/data/formato-sigue";
import { marcarFormatoFallido } from "@/features/formatos/data/marcar-formato-fallido";
import { marcarFormatoLlenando } from "@/features/formatos/data/marcar-formato-llenando";
import { obtenerInsumosFormatos } from "@/features/formatos/data/obtener-insumos-formatos";
import { llenarFormato } from "@/features/formatos/server/llenar-formato";
import { prepararFormatosIdea } from "@/features/formatos/server/preparar-formatos-idea";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { conDetencion } from "../con-detencion";
import { documentoRegistrado, formatosCancelados, formatosSolicitados } from "../events";

/**
 * Llena los formatos de la ART que le tocan al proyecto en la etapa en que va
 * (`features/formatos/domain/momentos.ts`) y los deja en el expediente. Se
 * pide al aprobar la idea, al pasar a Estructuración, al pasar a Formulación y
 * al aprobar el documento técnico.
 *
 * Cada formato es un paso durable y corren a la vez: si uno falla, Inngest
 * reintenta solo ese, y si se agotan los intentos queda marcado como fallido
 * sin tumbar a los demás.
 */
export const llenarFormatosFn = inngest.createFunction(
  {
    id: "llenar-formatos",
    triggers: [formatosSolicitados],
    cancelOn: [{ event: formatosCancelados, match: "data.proyectoId" }],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
  },
  async ({ event, step }) => {
    const { proyectoId, formato } = event.data;

    const insumos = async (ideacionId: string) => {
      const datos = await obtenerInsumosFormatos({ proyectoId, ideacionId });
      if (!datos) throw new NonRetriableError(`La idea ${ideacionId} no está aprobada o el proyecto ${proyectoId} no existe`);
      return datos;
    };

    const { ideacionId, ids } = await step.run("preparar", async (): Promise<{ ideacionId: string | null; ids: string[] }> => {
      const ideacionId = event.data.ideacionId ?? (await obtenerIdeaAprobada(proyectoId))?.id;
      // Un proyecto anterior a Ideación puede avanzar de etapa sin idea: no hay con qué llenar.
      if (!ideacionId) return { ideacionId: null, ids: [] };
      if (formato) {
        if (!(formato in FORMATOS)) throw new NonRetriableError(`Formato no reconocido: ${formato}`);
        await encolarFormato({ proyectoId, formato, ideacionId });
        return { ideacionId, ids: [formato] };
      }
      const lista = await prepararFormatosIdea({ proyectoId, ideacionId, soloFaltantes: !event.data.ideacionId });
      if (!lista) throw new NonRetriableError(`La idea ${ideacionId} no está aprobada o el proyecto ${proyectoId} no existe`);
      return { ideacionId, ids: lista };
    });
    if (!ideacionId) return { proyectoId, llenados: 0, fallidos: 0 };

    const resultados = await Promise.all(
      ids.map((id) =>
        step
          .run(`llenar-${id}`, async () => {
            const corrida = await marcarFormatoLlenando({ proyectoId, formato: id });
            if (!corrida) throw new NonRetriableError(`El llenado de ${id} se detuvo`);
            const { proyecto, perfil, investigacion } = await insumos(ideacionId);
            try {
              return await conDetencion(
                () => formatoSigue({ proyectoId, formato: id, corrida }),
                (abortSignal) => llenarFormato({ proyecto, perfil, investigacion, formato: FORMATOS[id as IdFormato], corrida, abortSignal }),
              );
            } finally {
              await flushTelemetria();
            }
          })
          .catch(async (err: unknown) => {
            const mensaje = err instanceof Error ? err.message : String(err);
            await step.run(`fallo-${id}`, () => marcarFormatoFallido({ proyectoId, formato: id, error: mensaje }));
            return null;
          }),
      ),
    );

    const versiones = resultados.flatMap((r) => (r ? [r.versionId] : []));
    // El texto de los documentos se extrae como el de cualquier subida, para que el chat y el evaluador los lean.
    if (versiones.length > 0) {
      await step.sendEvent(
        "extraer-textos",
        versiones.map((versionId) => documentoRegistrado.create({ versionId })),
      );
    }

    return { proyectoId, llenados: versiones.length, fallidos: ids.length - versiones.length };
  },
);
