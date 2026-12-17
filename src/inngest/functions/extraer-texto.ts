import { obtenerVersion } from "@/features/proyectos/data/obtener-version";
import { extraerYGuardar } from "@/features/proyectos/server/textos-expediente";
import { descargarDocumento } from "@/lib/storage";
import { inngest } from "../client";
import { env } from "@/env";
import { clasificacionSolicitada, documentoRegistrado } from "../events";

/**
 * Extrae el texto de una versión de un documento al subirla y lo guarda, para que el chat y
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
    const { versionId } = event.data;
    // El binario se descarga y se usa dentro del paso: su salida queda
    // guardada en Inngest y debe ser pequeña.
    const resultado = await step.run("extraer-y-guardar", async () => {
      const version = await obtenerVersion(versionId);
      if (!version) return { versionId, omitido: "El documento ya no existe" };
      const { estado, paginas, texto } = await extraerYGuardar(version, await descargarDocumento(version.storagePath));
      return { versionId, estado, paginas, caracteres: texto?.length ?? 0 };
    });
    if (env.IA_PROVEEDOR === "deepinfra" && "caracteres" in resultado && resultado.caracteres) {
      await step.sendEvent("clasificar-soporte", clasificacionSolicitada.create({ versionId }));
    }
    return resultado;
  },
);
