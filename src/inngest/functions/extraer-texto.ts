import { obtenerDocumento } from "@/features/proyectos/data/obtener-documento";
import { extraerYGuardar } from "@/features/proyectos/server/textos-expediente";
import { descargarDocumento } from "@/lib/storage";
import { inngest } from "../client";
import { documentoRegistrado } from "../events";

/**
 * Extrae el texto de un documento al subirlo y lo guarda, para que el chat y
 * el evaluador no lo vuelvan a extraer en cada llamada. Si falla o aún no
 * termina, quien necesite el texto lo extrae en ese momento
 * (`entradasExpediente`), así que esta función solo adelanta el trabajo.
 */
export const extraerTextoFn = inngest.createFunction(
  {
    id: "extraer-texto",
    triggers: [documentoRegistrado],
    retries: 2,
    // Leer un PDF de cientos de páginas ocupa memoria: pocos a la vez.
    concurrency: { limit: 3 },
  },
  async ({ event, step }) => {
    const { documentoId } = event.data;
    // El binario se descarga y se usa dentro del paso: su salida queda
    // guardada en Inngest y debe ser pequeña.
    return step.run("extraer-y-guardar", async () => {
      const doc = await obtenerDocumento(documentoId);
      if (!doc) return { documentoId, omitido: "El documento ya no existe" };
      const { estado, paginas, texto } = await extraerYGuardar(doc, await descargarDocumento(doc.storagePath));
      return { documentoId, estado, paginas, caracteres: texto?.length ?? 0 };
    });
  },
);
