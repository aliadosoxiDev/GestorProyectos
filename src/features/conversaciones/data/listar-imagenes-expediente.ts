import "server-only";
import { expedienteVigente } from "@/db/expediente";

/**
 * Las imágenes PNG y JPEG vigentes del expediente: los logos de los socios,
 * de la entidad o del contribuyente y las fotos o mapas que Hugo puede poner
 * en sus documentos.
 */
export async function listarImagenesExpediente(proyectoId: string) {
  const documentos = await expedienteVigente(proyectoId);
  return documentos
    .filter((d) => d.mimeType === "image/png" || d.mimeType === "image/jpeg")
    .map(({ nombre, mimeType, storagePath, tamanoBytes }) => ({ nombre, mimeType, storagePath, tamanoBytes }));
}
