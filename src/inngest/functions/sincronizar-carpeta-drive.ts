import { listarCarpetasDriveActivas } from "@/features/expediente/data/listar-carpetas-drive-activas";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { actualizarArchivosDrive } from "@/features/expediente/data/actualizar-archivos-drive";
import { terminarSincronizacionDrive } from "@/features/expediente/data/terminar-sincronizacion-drive";
import { ErrorDrive } from "@/features/expediente/server/google-drive";
import { tandaDeCopia } from "@/features/expediente/domain/drive";
import { confirmarDesaparecidos, copiarArchivoDrive, planearSincronizacion } from "@/features/expediente/server/sincronizar-drive";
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
/** Espera antes de volver a mirar los archivos que no aparecieron, y la de cuando falta buena parte de la carpeta. */
const PAUSA_DESAPARECIDOS = "2m";
const PAUSA_DESAPARICION_MASIVA = "15m";

/**
 * Copia al expediente lo que cambió en la carpeta de Google Drive del
 * proyecto, en un solo sentido. Recorre la carpeta (solo metadatos), compara
 * con lo copiado y descarga cada archivo nuevo o cambiado en su propio paso.
 * Lo que solo cambió de nombre se aplica sin descargar, y lo que ya no está en
 * Drive se marca después de comprobarlo con una segunda lectura.
 * Si Drive dice que la cuenta ya no ve la carpeta, la marca `sin_acceso` y
 * conserva lo copiado. La revisión de cada hora la recupera si la vuelven a compartir.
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
    const { proyectoId, saltar = [] } = event.data;

    const plan = await step.run("planear", async () => {
      const carpeta = await obtenerCarpetaDrive(proyectoId);
      if (!carpeta || carpeta.estado === "pausada") return null;
      try {
        return { ...(await planearSincronizacion(proyectoId, carpeta.carpetaId)), carpetaId: carpeta.carpetaId };
      } catch (err) {
        if (err instanceof ErrorDrive && err.sinAcceso) {
          const error = "La cuenta del gestor ya no tiene acceso a la carpeta. Vuelve a compartirla o desvincúlala.";
          await terminarSincronizacionDrive(proyectoId, { error, sinAcceso: true }, carpeta.carpetaId);
          return null;
        }
        throw err;
      }
    });
    if (!plan) return { proyectoId, omitida: "Sin carpeta activa o sin acceso a ella" };

    const { carpetaId } = plan;
    const { tanda, pendientes, saltados } = tandaDeCopia(plan, saltar, MAX_DESCARGAS_POR_CORRIDA);
    const versiones: string[] = [];
    const fallidos: (ArchivoOmitidoDrive & { id: string })[] = [];
    for (let i = 0; i < tanda.length; i += DESCARGAS_SIMULTANEAS) {
      const grupo = tanda.slice(i, i + DESCARGAS_SIMULTANEAS);
      const resultados = await Promise.all(
        grupo.map((archivo) =>
          step
            .run(`copiar-${archivo.id}`, () => copiarArchivoDrive(proyectoId, carpetaId, archivo))
            // Un archivo que falla no detiene la carpeta: queda anotado y se reintenta en la próxima corrida.
            .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })),
        ),
      );
      resultados.forEach((r, j) => {
        if ("error" in r) fallidos.push({ id: grupo[j].id, ruta: grupo[j].ruta, motivo: r.error });
        else if (r.versionId) versiones.push(r.versionId);
      });
    }

    await step.run("aplicar-cambios", () =>
      actualizarArchivosDrive({
        proyectoId,
        metadatos: plan.metadatos,
        desaparecidos: [],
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

    const omitidos: ArchivoOmitidoDrive[] = [
      ...plan.omitidos,
      ...saltados.map(({ ruta }) => ({ ruta, motivo: "No se pudo copiar. Se vuelve a intentar en la próxima revisión" })),
      ...fallidos.map(({ ruta, motivo }) => ({ ruta, motivo })),
    ];
    await step.run("terminar", () => terminarSincronizacionDrive(proyectoId, { error: null, omitidos }, carpetaId));

    if (pendientes > 0) {
      await step.sendEvent("continuar", carpetaDriveSincronizacion.create({ proyectoId, saltar: [...saltar, ...fallidos.map((f) => f.id)] }));
    } else if (plan.desaparecidos.length > 0) {
      // Va al final: lo copiado ya se puede leer mientras se comprueba.
      await step.sleep("esperar-desaparecidos", plan.desaparicionMasiva ? PAUSA_DESAPARICION_MASIVA : PAUSA_DESAPARECIDOS);
      await step
        .run("marcar-desaparecidos", async () => {
          const desaparecidos = await confirmarDesaparecidos(proyectoId, carpetaId, plan.desaparecidos.map((d) => d.archivoId));
          if (desaparecidos.length > 0) await actualizarArchivosDrive({ proyectoId, metadatos: [], desaparecidos, reaparecidos: [] });
          return { marcados: desaparecidos.length };
        })
        // Sin la segunda lectura no se marca nada: lo decide la próxima revisión.
        .catch((err: unknown) => console.warn("sincronizar-carpeta-drive: no se pudo comprobar lo que ya no aparece:", err));
    }

    return { proyectoId, copiados: versiones.length, fallidos: fallidos.length, pendientes };
  },
);

/** Cada hora revisa las carpetas que no están pausadas: los expedientes cambian unas pocas veces por semana. */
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
