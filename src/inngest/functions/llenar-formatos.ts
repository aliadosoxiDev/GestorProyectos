import { NonRetriableError } from "inngest";
import { datosFormatos, FORMATOS, formatosDelProyecto, type IdFormato } from "@/features/formatos/domain/catalogo";
import { encolarFormato } from "@/features/formatos/data/encolar-formato";
import { marcarFormatoFallido } from "@/features/formatos/data/marcar-formato-fallido";
import { marcarFormatoLlenando } from "@/features/formatos/data/marcar-formato-llenando";
import { obtenerInsumosFormatos } from "@/features/formatos/data/obtener-insumos-formatos";
import { prepararFormatos } from "@/features/formatos/data/preparar-formatos";
import { llenarFormato } from "@/features/formatos/server/llenar-formato";
import { originalesSubidos } from "@/features/formatos/server/originales";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { documentoRegistrado, formatosSolicitados } from "../events";

/**
 * Arma el expediente desde Ideación: con la idea aprobada, Hugo llena los
 * formatos de la ART que aplican al proyecto (plantilla MGA, matriz de
 * riesgos, carta, certificados y diagnósticos) y los deja en el expediente.
 *
 * Cada formato es un paso durable y corren a la vez: si uno falla, Inngest
 * reintenta solo ese, y si se agotan los intentos queda marcado como fallido
 * sin tumbar a los demás.
 */
export const llenarFormatosFn = inngest.createFunction(
  {
    id: "llenar-formatos",
    triggers: [formatosSolicitados],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
  },
  async ({ event, step }) => {
    const { proyectoId, ideacionId, formato } = event.data;

    const insumos = async () => {
      const datos = await obtenerInsumosFormatos({ proyectoId, ideacionId });
      if (!datos) throw new NonRetriableError(`La idea ${ideacionId} no está aprobada o el proyecto ${proyectoId} no existe`);
      return datos;
    };

    const ids = await step.run("preparar", async () => {
      if (formato) {
        if (!(formato in FORMATOS)) throw new NonRetriableError(`Formato no reconocido: ${formato}`);
        const fila = await encolarFormato({ proyectoId, formato, ideacionId });
        if (!fila) throw new NonRetriableError(`El formato ${formato} no está en el expediente del proyecto ${proyectoId}`);
        return [formato];
      }
      const { proyecto, perfil } = await insumos();
      const { formatos } = formatosDelProyecto(datosFormatos(proyecto, perfil), perfil, new Set((await originalesSubidos()).keys()));
      const lista = formatos.map((f) => f.id);
      await prepararFormatos({ proyectoId, ideacionId, formatos: lista });
      return lista;
    });

    const resultados = await Promise.all(
      ids.map((id) =>
        step
          .run(`llenar-${id}`, async () => {
            await marcarFormatoLlenando({ proyectoId, formato: id });
            const { proyecto, perfil, investigacion } = await insumos();
            try {
              return await llenarFormato({ proyecto, perfil, investigacion, formato: FORMATOS[id as IdFormato] });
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
