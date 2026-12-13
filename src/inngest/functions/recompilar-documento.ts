import { NonRetriableError } from "inngest";
import { guardarPdfRearmado } from "@/features/formulacion/data/guardar-pdf-rearmado";
import { anotarErrorPdf } from "@/features/formulacion/data/anotar-error-pdf";
import { obtenerFormulacionConProyecto } from "@/features/formulacion/data/obtener-formulacion-con-proyecto";
import { armarPdf } from "@/features/formulacion/server/armar-pdf";
import { CompiladorNoConfiguradoError, DocumentoNoCompilaError } from "@/features/formulacion/server/compilador-latex";
import { eliminarArchivos } from "@/lib/storage";
import { inngest } from "../client";
import { formulacionEditada } from "../events";

/** Lo que lee el equipo cuando el PDF no se pudo volver a armar por un error que no es del documento. */
const ERROR_SERVICIO_PDF = "El servicio que arma el PDF no respondió.";

/** Borrar un PDF que ya no se usa es limpieza: si falla, no tumba el paso. */
async function borrarSinFallar(ruta: string) {
  await eliminarArchivos([ruta]).catch((err) => console.warn(`recompilar-documento: no se pudo borrar ${ruta}:`, err));
}

/**
 * Vuelve a armar el PDF de un documento técnico en revisión después de que
 * Hugo cambió un capítulo desde el hilo o el equipo deshizo el cambio. Cada
 * edición va a una ruta propia y borra la anterior, así nadie ve un PDF viejo
 * por caché. Varios cambios seguidos se juntan en una sola compilación.
 * Mientras el PDF no refleje el documento, este no se puede aprobar. Si falla,
 * queda el motivo en la formulación para que el equipo lo vea y reintente.
 */
export const recompilarDocumentoFn = inngest.createFunction(
  {
    id: "recompilar-documento",
    triggers: [formulacionEditada],
    debounce: { key: "event.data.formulacionId", period: "5s" },
    concurrency: { key: "event.data.formulacionId", limit: 1 },
    retries: 2,
    onFailure: async ({ event }) => {
      const { formulacionId } = event.data.event.data as { formulacionId: string };
      const formulacion = await obtenerFormulacionConProyecto(formulacionId);
      if (formulacion) await anotarErrorPdf({ formulacionId, edicion: formulacion.edicionesDocumento, error: ERROR_SERVICIO_PDF });
    },
  },
  async ({ event, step }) => {
    const { formulacionId } = event.data;
    return step.run("compilar", async () => {
      const formulacion = await obtenerFormulacionConProyecto(formulacionId);
      // Aprobada o reemplazada mientras tanto: su PDF ya no se toca.
      if (formulacion?.estado !== "esperando_revision" || !formulacion.documento) return { compilado: false };
      const edicion = formulacion.edicionesDocumento;

      let ruta: string;
      try {
        ruta = await armarPdf({ proyecto: formulacion.proyecto, formulacionId, documento: formulacion.documento, fecha: formulacion.createdAt, edicion });
      } catch (err) {
        // Volver a compilar el mismo documento daría lo mismo: se avisa y no se reintenta.
        if (err instanceof DocumentoNoCompilaError) {
          console.warn(`recompilar-documento: ${formulacionId} no compiló:`, err.message);
          await anotarErrorPdf({ formulacionId, edicion, error: "El PDF no compiló con el cambio." });
          return { compilado: false };
        }
        if (err instanceof CompiladorNoConfiguradoError) throw new NonRetriableError(err.message);
        throw err;
      }

      const { guardado, sobra } = await guardarPdfRearmado({ formulacionId, edicion, pdfPath: ruta });
      if (sobra) await borrarSinFallar(sobra);
      return { compilado: guardado, edicion };
    });
  },
);
