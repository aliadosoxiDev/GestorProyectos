import { NonRetriableError } from "inngest";
import { listarCarpetasDriveActivas } from "@/features/expediente/data/listar-carpetas-drive-activas";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { actualizarArchivosDrive } from "@/features/expediente/data/actualizar-archivos-drive";
import { terminarSincronizacionDrive } from "@/features/expediente/data/terminar-sincronizacion-drive";
import { ErrorDrive } from "@/features/expediente/server/google-drive";
import { copiarArchivoDrive, planearSincronizacion } from "@/features/expediente/server/sincronizar-drive";
import type { ArchivoOmitidoDrive } from "@/db/schema";
import { inngest } from "../client";
import { carpetaDriveSincronizacion, documentoRegistrado } from "../events";

/**
 * Descargas por corrida. Cada una es un paso de Inngest: una carpeta enorme se
 * copia en varias corridas encadenadas, sin acercarse al tope de pasos.
 */
const MAX_DESCARGAS_POR_CORRIDA = 200;
/** Descargas a la vez: cada una puede ocupar hasta 50 MB en memoria. */
const DESCARGAS_SIMULTANEAS = 4;

/**
 * Copia al expediente lo que cambió en la carpeta de Google Drive del
 * proyecto, en un solo sentido. Recorre la carpeta (solo metadatos), compara
 * con lo copiado y descarga cada archivo nuevo o cambiado en su propio paso.
 * Lo que solo cambió de nombre o ya no está en Drive se aplica sin descargar.
 * Si Drive dice que la cuenta ya no ve la carpeta, la marca `sin_acceso` y
 * conserva lo copiado.
 */
export const sincronizarCarpetaDriveFn = inngest.createFunction(
  {
    id: "sincronizar-carpeta-drive",
    triggers: [carpetaDriveSincronizacion],
    retries: 2,
    // Dos corridas a la vez sobre la misma carpeta crearían versiones duplicadas.
    concurrency: { key: "event.data.proyectoId", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { proyectoId } = event.data.event.data as { proyectoId: string };
      await terminarSincronizacionDrive(proyectoId, { error: error.message, sinAcceso: false });
    },
  },
  async ({ event, step }) => {
    const { proyectoId } = event.data;

    const plan = await step.run("planear", async () => {
      const carpeta = await obtenerCarpetaDrive(proyectoId);
      if (!carpeta || carpeta.estado === "pausada") return null;
      try {
        return await planearSincronizacion(proyectoId, carpeta.carpetaId);
      } catch (err) {
        if (err instanceof ErrorDrive && err.sinAcceso) {
          await terminarSincronizacionDrive(proyectoId, {
            error: "La cuenta del gestor ya no tiene acceso a la carpeta. Vuelve a compartirla o desvincúlala.",
            sinAcceso: true,
          });
          throw new NonRetriableError(err.message);
        }
        throw err;
      }
    });
    if (!plan) return { proyectoId, omitida: "Sin carpeta activa" };

    const porCopiar = [...plan.nuevos, ...plan.cambiados];
    const tanda = porCopiar.slice(0, MAX_DESCARGAS_POR_CORRIDA);
    const versiones: string[] = [];
    const fallidos: ArchivoOmitidoDrive[] = [];
    for (let i = 0; i < tanda.length; i += DESCARGAS_SIMULTANEAS) {
      const grupo = tanda.slice(i, i + DESCARGAS_SIMULTANEAS);
      const resultados = await Promise.all(
        grupo.map((archivo) =>
          step
            .run(`copiar-${archivo.id}`, () => copiarArchivoDrive(proyectoId, archivo))
            // Un archivo que falla no detiene la carpeta: queda anotado y se reintenta en la próxima corrida.
            .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })),
        ),
      );
      resultados.forEach((r, j) => {
        if ("error" in r) fallidos.push({ ruta: grupo[j].ruta, motivo: r.error });
        else if (r.versionId) versiones.push(r.versionId);
      });
    }

    await step.run("aplicar-cambios", () =>
      actualizarArchivosDrive({
        proyectoId,
        metadatos: plan.metadatos,
        desaparecidos: plan.desaparecidos.map((d) => d.archivoId),
        reaparecidos: plan.reaparecidos.map((d) => d.archivoId),
      }),
    );

    // El texto se extrae como el de cualquier subida, para que el chat y los agentes lo lean.
    if (versiones.length > 0) {
      await step.sendEvent(
        "extraer-textos",
        versiones.map((versionId) => documentoRegistrado.create({ versionId })),
      );
    }

    await step.run("terminar", () => terminarSincronizacionDrive(proyectoId, { error: null, omitidos: [...plan.omitidos, ...fallidos] }));

    const pendientes = porCopiar.length - tanda.length;
    if (pendientes > 0) await step.sendEvent("continuar", carpetaDriveSincronizacion.create({ proyectoId }));

    return { proyectoId, copiados: versiones.length, fallidos: fallidos.length, pendientes };
  },
);

/** Cada hora revisa las carpetas activas: los expedientes cambian unas pocas veces por semana. */
export const programarSincronizacionDriveFn = inngest.createFunction(
  { id: "programar-sincronizacion-drive", triggers: [{ cron: "TZ=America/Bogota 0 * * * *" }] },
  async ({ step }) => {
    const carpetas = await step.run("listar-carpetas", () => listarCarpetasDriveActivas());
    if (carpetas.length > 0) {
      await step.sendEvent(
        "sincronizar",
        carpetas.map(({ proyectoId }) => carpetaDriveSincronizacion.create({ proyectoId })),
      );
    }
    return { carpetas: carpetas.length };
  },
);
