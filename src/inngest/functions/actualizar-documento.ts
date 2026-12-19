import { marcarSiCambiaronLosDatos } from "@/features/formulacion/server/documento-al-dia";
import { inngest } from "../client";
import { datosProyectoCambiados, formulacionEditada } from "../events";

/**
 * El documento técnico es una vista del modelo MGA y del presupuesto: cuando
 * cambian, si el documento en revisión se ve distinto, se marca como editado
 * y se vuelve a validar y a armar su PDF (`recompilar-documento`). Varios
 * cambios seguidos (una edición en el panel, una respuesta de Hugo con varias
 * cifras) se juntan en una sola revisión.
 */
export const actualizarDocumentoFn = inngest.createFunction(
  {
    id: "actualizar-documento",
    triggers: [datosProyectoCambiados],
    debounce: { key: "event.data.proyectoId", period: "5s" },
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    retries: 2,
  },
  async ({ event, step }) => {
    const formulacionId = await step.run("revisar-datos", () => marcarSiCambiaronLosDatos(event.data.proyectoId));
    if (!formulacionId) return { actualizado: false };
    await step.sendEvent("recompilar-pdf", formulacionEditada.create({ formulacionId }));
    return { actualizado: true, formulacionId };
  },
);
