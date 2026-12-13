import { NonRetriableError } from "inngest";
import { obtenerFormulacionConProyecto } from "@/features/formulacion/data/obtener-formulacion-con-proyecto";
import { armarPdf } from "@/features/formulacion/server/armar-pdf";
import { CompiladorNoConfiguradoError, DocumentoNoCompilaError } from "@/features/formulacion/server/compilador-latex";
import { inngest } from "../client";
import { formulacionEditada } from "../events";

/**
 * Vuelve a armar el PDF de un documento técnico en revisión después de que
 * Hugo cambió un capítulo desde el hilo o el equipo deshizo el cambio. Va a la
 * misma ruta del bucket, así el enlace del documento no cambia. Varios cambios
 * seguidos se juntan en una sola compilación.
 */
export const recompilarDocumentoFn = inngest.createFunction(
  {
    id: "recompilar-documento",
    triggers: [formulacionEditada],
    debounce: { key: "event.data.formulacionId", period: "5s" },
    concurrency: { key: "event.data.formulacionId", limit: 1 },
    retries: 2,
  },
  async ({ event, step }) => {
    const { formulacionId } = event.data;
    return step.run("compilar", async () => {
      const formulacion = await obtenerFormulacionConProyecto(formulacionId);
      // Aprobada o reemplazada mientras tanto: su PDF ya no se toca.
      if (formulacion?.estado !== "esperando_revision" || !formulacion.documento) return { compilado: false };
      try {
        await armarPdf({ proyecto: formulacion.proyecto, formulacionId, documento: formulacion.documento, fecha: formulacion.createdAt });
      } catch (err) {
        if (err instanceof DocumentoNoCompilaError || err instanceof CompiladorNoConfiguradoError) throw new NonRetriableError(err.message);
        throw err;
      }
      return { compilado: true };
    });
  },
);
