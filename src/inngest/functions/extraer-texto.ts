import { obtenerVersion } from "@/features/expediente/data/obtener-version";
import { indexarVersion } from "@/features/expediente/server/indexar-texto";
import { extraerYGuardar } from "@/features/expediente/server/textos-expediente";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { descargarDocumento } from "@/lib/storage";
import { inngest } from "../client";
import { env } from "@/env";
import { clasificacionSolicitada, documentoRegistrado, evidenciaSolicitada } from "../events";

/**
 * Extrae el texto de una versión de un documento al subirla y lo guarda, para que el chat y
 * el evaluador no lo vuelvan a extraer en cada llamada. Si falla o aún no
 * termina, quien necesite el texto lo extrae en ese momento
 * (`entradasExpediente`), así que esta función solo adelanta el trabajo.
 * También deja el texto indexado para la búsqueda en Postgres.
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
      // La lectura en línea pudo terminar mientras la versión esperaba en la cola.
      if (version.texto?.version === VERSION_EXTRACCION && version.texto.caracteres) {
        const { estado, paginas, caracteres, indice } = version.texto;
        return { versionId, estado, paginas, caracteres, indexado: indice !== null };
      }
      const { estado, paginas, texto, indexado } = await extraerYGuardar(version, await descargarDocumento(version.storagePath));
      return { versionId, estado, paginas, caracteres: texto?.length ?? 0, indexado };
    });
    // Si indexar falló al guardar, se reintenta aparte sin volver a extraer.
    // Un error aquí lo reintenta Inngest. Null es un texto que cambió o se borró.
    if ("indexado" in resultado && resultado.caracteres && !resultado.indexado) {
      await step.run("indexar", async () => ({ fragmentos: await indexarVersion(versionId) }));
    }
    if ("caracteres" in resultado && resultado.caracteres) {
      await step.sendEvent("evidencia-mga", evidenciaSolicitada.create({ versionId }));
    }
    if (env.IA_PROVEEDOR === "deepinfra" && "caracteres" in resultado && resultado.caracteres) {
      await step.sendEvent("clasificar-soporte", clasificacionSolicitada.create({ versionId }));
    }
    return resultado;
  },
);
