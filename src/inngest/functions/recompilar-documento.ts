import { NonRetriableError } from "inngest";
import { guardarRevalidacion } from "@/features/formulacion/data/guardar-revalidacion";
import { obtenerInsumosFormulacion, obtenerInsumosSinTexto } from "@/features/formulacion/data/obtener-insumos-formulacion";
import { dictamenVigente } from "@/features/formulacion/domain/estados";
import { huellaDocumento } from "@/features/formulacion/domain/huella-documento";
import { revisarDocumento } from "@/features/formulacion/server/revisar-documento";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { guardarPdfRearmado } from "@/features/formulacion/data/guardar-pdf-rearmado";
import { anotarErrorPdf } from "@/features/formulacion/data/anotar-error-pdf";
import { obtenerFormulacionConProyecto } from "@/features/formulacion/data/obtener-formulacion-con-proyecto";
import { armarPdf } from "@/features/formulacion/server/armar-pdf";
import { obtenerDatosDocumento } from "@/features/formulacion/data/obtener-datos-documento";
import { documentoConDatos } from "@/features/formulacion/vistas";
import { CompiladorNoConfiguradoError, DocumentoNoCompilaError } from "@/lib/documentos/compilador-latex";
import { eliminarArchivos } from "@/lib/storage";
import { inngest } from "../client";
import { formulacionEditada } from "../events";

/** Borrar un PDF que ya no se usa es limpieza: si falla, no tumba el paso. */
async function borrarSinFallar(ruta: string) {
  await eliminarArchivos([ruta]).catch((err) => console.warn(`recompilar-documento: no se pudo borrar ${ruta}:`, err));
}

/**
 * Vuelve a armar el PDF de un documento técnico en revisión después de que
 * Hugo cambió un capítulo desde el hilo, el equipo deshizo el cambio o
 * cambiaron los datos que muestra (el modelo MGA o el presupuesto). Cada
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
  },
  async ({ event, step }) => {
    const { formulacionId } = event.data;
    const edicion = await step.run("fijar-edicion", async () => {
      const fila = await obtenerFormulacionConProyecto(formulacionId);
      return fila?.estado === "esperando_revision" && fila.documento ? fila.edicionesDocumento : null;
    });
    if (edicion === null) return { compilado: false };

    // Un reintento de la compilación reutiliza el dictamen ya guardado.
    try {
      await step.run("revalidar", async () => {
        const fila = await obtenerFormulacionConProyecto(formulacionId);
        if (fila?.estado !== "esperando_revision" || !fila.documento || fila.edicionesDocumento !== edicion || dictamenVigente(fila)) return;
        const sinTexto = await obtenerInsumosSinTexto(formulacionId);
        if (!sinTexto) return;
        // Deshacer antes de que termine la validación deja el documento igual al del último dictamen.
        if (fila.validacion?.huella === huellaDocumento(documentoConDatos(fila.documento, sinTexto.datos))) {
          await guardarRevalidacion({ formulacionId, edicion, validacion: fila.validacion });
          return;
        }
        const datos = await obtenerInsumosFormulacion(formulacionId);
        if (!datos) return;
        try {
          const { validacion, ...resultado } = await revisarDocumento(datos, fila.documento, fila.rondas);
          await guardarRevalidacion({ formulacionId, edicion, validacion, ...resultado });
        } finally {
          await flushTelemetria();
        }
      });
    } catch (err) {
      await step.run("error-validacion", () => anotarErrorPdf({ formulacionId, edicion, error: "No se pudo validar el documento." }));
      throw err;
    }

    try {
      return await step.run("compilar", async () => {
        const formulacion = await obtenerFormulacionConProyecto(formulacionId);
        if (
          formulacion?.estado !== "esperando_revision" || !formulacion.documento ||
          formulacion.edicionesDocumento !== edicion || !dictamenVigente(formulacion) || formulacion.pdfDeEdicion >= edicion
        ) return { compilado: false };

        let ruta: string;
        // Si los datos cambiaron desde la validación, `actualizar-documento` marca otra edición y se vuelve a validar y armar.
        const datos = await obtenerDatosDocumento(formulacion.proyecto.id);
        try {
          ruta = await armarPdf({ proyecto: formulacion.proyecto, formulacionId, documento: formulacion.documento, datos, fecha: formulacion.createdAt, edicion });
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

        const { guardado, sobra } = await guardarPdfRearmado({ formulacionId, edicion, pdfPath: ruta, datos });
        if (sobra) await borrarSinFallar(sobra);
        return { compilado: guardado, edicion };
      });
    } catch (err) {
      await step.run("error-compilacion", () => anotarErrorPdf({ formulacionId, edicion, error: "El servicio que arma el PDF no respondió." }));
      throw err;
    }
  },
);
