import "server-only";
import { documentoConHuella } from "@/features/expediente/data/documento-con-huella";
import { documentoDeArchivoDrive } from "@/features/expediente/data/documento-de-archivo-drive";
import { inngest } from "@/inngest/client";
import { carpetaDriveSincronizacion } from "@/inngest/events";
import { crearAdjunto } from "../data/crear-adjunto";

/** Varios archivos traídos a la vez piden una sola revisión de la carpeta. */
const TURNO_MS = 60_000;

/**
 * Registra un archivo subido para un chat y reconoce si ya está en el
 * expediente, por ser idéntico o por venir del mismo archivo de Drive: así no
 * se ofrece pasarlo otra vez y no queda repetido. Si la copia del expediente
 * es distinta, adelanta la sincronización de la carpeta.
 */
export async function registrarAdjuntoDelChat(
  { driveId, ...datos }: Omit<Parameters<typeof crearAdjunto>[0], "documentoId"> & { driveId: string | null },
): Promise<{ id: string; enExpediente: string | null }> {
  const { proyectoId, sha256 } = datos;
  const deDrive = driveId ? await documentoDeArchivoDrive(proyectoId, driveId) : null;
  const documento = deDrive ?? (sha256 ? await documentoConHuella(proyectoId, sha256) : null);
  const id = await crearAdjunto({ ...datos, documentoId: documento?.id ?? null });

  if (deDrive && deDrive.sha256 !== sha256) {
    const turno = Math.floor(Date.now() / TURNO_MS);
    await inngest
      .send(carpetaDriveSincronizacion.create({ proyectoId, automatica: true }, { id: `drive-desde-chat-${proyectoId}-${turno}` }))
      // La revisión programada lo trae de todas formas.
      .catch((err: unknown) => console.warn("registrar-adjunto: no se pudo adelantar la copia de la carpeta:", err));
  }
  return { id, enExpediente: documento?.nombre ?? null };
}
