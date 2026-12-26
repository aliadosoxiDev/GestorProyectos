import { listarCarpetasDriveActivas } from "@/features/expediente/data/listar-carpetas-drive-activas";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { actualizarArchivosDrive } from "@/features/expediente/data/actualizar-archivos-drive";
import { terminarSincronizacionDrive } from "@/features/expediente/data/terminar-sincronizacion-drive";
import { quitarComprobacionDrive } from "@/features/expediente/data/quitar-comprobacion-drive";
import { ErrorDrive } from "@/features/expediente/server/google-drive";
import { descargaFallida, tandaDeCopia } from "@/features/expediente/domain/drive";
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
const MINUTO_MS = 60_000;

/** Marca la carpeta `sin_acceso` si Drive dijo que la cuenta ya no la ve. False si el error es otro. */
async function anotarSinAcceso(err: unknown, proyectoId: string, carpetaId: string): Promise<boolean> {
  if (!(err instanceof ErrorDrive) || !err.sinAcceso) return false;
  const error = "La carpeta ya no está compartida con el gestor o está en la papelera de Drive. Lo copiado se conserva. Vuelve a compartirla o desvincúlala.";
  await terminarSincronizacionDrive(proyectoId, { error, sinAcceso: true }, carpetaId);
  await quitarComprobacionDrive(proyectoId, carpetaId);
  return true;
}

/**
 * Copia al expediente lo que cambió en la carpeta de Google Drive del
 * proyecto, en un solo sentido. Recorre la carpeta (solo metadatos), compara
 * con lo copiado y descarga cada archivo nuevo o cambiado en su propio paso.
 * Lo que solo cambió de nombre se aplica sin descargar, y lo que ya no está en
 * Drive se marca después de comprobarlo con una segunda lectura.
 * Si Drive dice que la cuenta ya no ve la carpeta, la marca `sin_acceso` y
 * conserva lo copiado. La revisión programada la recupera si la vuelven a compartir.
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
    const { proyectoId, automatica = false } = event.data;

    const plan = await step.run("planear", async () => {
      const carpeta = await obtenerCarpetaDrive(proyectoId);
      if (!carpeta || carpeta.estado === "pausada") return null;
      try {
        const { nuevos, cambiados, omitidos, ...plan } = await planearSincronizacion(proyectoId, carpeta.carpetaId);
        // Si lo pidió una persona, se intenta todo otra vez.
        const { apartados, ...copia } = tandaDeCopia({ nuevos, cambiados }, automatica ? carpeta.omitidos : [], MAX_DESCARGAS_POR_CORRIDA, new Date());
        const porHacer = copia.tanda.length + plan.metadatos.length + plan.reaparecidos.length + plan.desaparecidos.length;
        const sinCopiar = [...omitidos, ...apartados];
        // Casi todas las revisiones terminan aquí: un solo paso, porque Inngest cobra por paso.
        if (porHacer === 0) {
          await terminarSincronizacionDrive(proyectoId, { error: null, omitidos: sinCopiar }, carpeta.carpetaId);
          return null;
        }
        return { ...plan, ...copia, omitidos: sinCopiar, carpetaId: carpeta.carpetaId };
      } catch (err) {
        if (await anotarSinAcceso(err, proyectoId, carpeta.carpetaId)) return null;
        throw err;
      }
    });
    if (!plan) return { proyectoId, omitida: "Sin cambios, sin carpeta activa o sin acceso a ella" };

    const { carpetaId, tanda, pendientes } = plan;
    const versiones: string[] = [];
    const fallidos: { archivo: (typeof tanda)[number]; motivo: string }[] = [];
    for (let i = 0; i < tanda.length; i += DESCARGAS_SIMULTANEAS) {
      const grupo = tanda.slice(i, i + DESCARGAS_SIMULTANEAS);
      const resultados = await Promise.all(
        grupo.map((archivo) =>
          step
            .run(`copiar-${archivo.id}`, () => copiarArchivoDrive(proyectoId, carpetaId, archivo))
            // Un archivo que falla no detiene la carpeta: queda anotado y se reintenta más tarde.
            .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) })),
        ),
      );
      resultados.forEach((r, j) => {
        if ("error" in r) fallidos.push({ archivo: grupo[j], motivo: r.error });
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

    await step.run("terminar", () => {
      const ahora = new Date();
      const omitidos: ArchivoOmitidoDrive[] = [...plan.omitidos, ...fallidos.map((f) => descargaFallida(f.archivo, f.motivo, ahora))];
      if (pendientes === 0 && plan.desaparecidos.length > 0) {
        // Un minuto de margen sobre la pausa. Si la comprobación falla, el aviso vence solo.
        const hasta = new Date(ahora.getTime() + (plan.desaparicionMasiva ? 16 : 3) * MINUTO_MS).toISOString();
        omitidos.push({ ruta: "", motivo: "", comprobando: { archivos: plan.desaparecidos.length, hasta } });
      }
      return terminarSincronizacionDrive(proyectoId, { error: null, omitidos, faltan: pendientes }, carpetaId);
    });

    if (pendientes > 0) {
      // Automática: salta lo que acaba de fallar, que ya quedó anotado.
      await step.sendEvent("continuar", carpetaDriveSincronizacion.create({ proyectoId, automatica: true }));
    } else if (plan.desaparecidos.length > 0) {
      // Va al final: lo copiado ya se puede leer mientras se comprueba.
      await step.sleep("esperar-desaparecidos", plan.desaparicionMasiva ? PAUSA_DESAPARICION_MASIVA : PAUSA_DESAPARECIDOS);
      await step
        .run("marcar-desaparecidos", async () => {
          let desaparecidos: string[];
          try {
            desaparecidos = await confirmarDesaparecidos(proyectoId, carpetaId, plan.desaparecidos.map((d) => d.archivoId));
          } catch (err) {
            // No los borraron: el gestor perdió el acceso a la carpeta.
            if (await anotarSinAcceso(err, proyectoId, carpetaId)) return { marcados: 0 };
            throw err;
          }
          if (desaparecidos.length > 0) await actualizarArchivosDrive({ proyectoId, metadatos: [], desaparecidos, reaparecidos: [] });
          await quitarComprobacionDrive(proyectoId, carpetaId);
          return { marcados: desaparecidos.length };
        })
        // Sin la segunda lectura no se marca nada: lo decide la próxima revisión.
        .catch((err: unknown) => console.warn("sincronizar-carpeta-drive: no se pudo comprobar lo que ya no aparece:", err));
    }

    return { proyectoId, copiados: versiones.length, fallidos: fallidos.length, pendientes };
  },
);

/**
 * Revisa las carpetas que no están pausadas: cada 15 minutos de lunes a sábado
 * de 7 a. m. a 7 p. m., y cada hora el resto del tiempo.
 */
export const programarSincronizacionDriveFn = inngest.createFunction(
  {
    id: "programar-sincronizacion-drive",
    triggers: [
      { cron: "TZ=America/Bogota */15 7-18 * * 1-6" },
      { cron: "TZ=America/Bogota 0 0-6,19-23 * * 1-6" },
      { cron: "TZ=America/Bogota 0 * * * 0" },
    ],
  },
  async ({ step }) => {
    const carpetas = await step.run("listar-carpetas", () => listarCarpetasDriveActivas());
    if (carpetas.length > 0) {
      await step.sendEvent(
        "sincronizar",
        carpetas.map(({ proyectoId }) => carpetaDriveSincronizacion.create({ proyectoId, automatica: true })),
      );
    }
    return { carpetas: carpetas.length };
  },
);
