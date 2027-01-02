import "server-only";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { documentoConHuella } from "@/features/expediente/data/documento-con-huella";
import { inngest } from "@/inngest/client";
import { documentoRegistrado } from "@/inngest/events";
import { huellaArchivo } from "@/lib/documentos/extraer-texto";
import { descargarDocumento, rutaDocumento, subirArchivo } from "@/lib/storage";
import { anotarAdjuntoEnExpediente } from "../data/anotar-adjunto-en-expediente";
import { obtenerAdjunto } from "../data/obtener-adjunto";

/**
 * Copia al expediente un archivo de un chat. Es una copia y no el mismo
 * archivo: quitar el documento borra el suyo, y el chat conserva lo que mostró.
 * Si el expediente ya tiene uno idéntico, solo queda anotado cuál es.
 */
export async function copiarAdjuntoAlExpediente(
  { proyectoId, adjuntoId, usuarioId }: { proyectoId: string; adjuntoId: string; usuarioId: string },
): Promise<{ error: string } | null> {
  const adjunto = await obtenerAdjunto(proyectoId, adjuntoId);
  if (!adjunto) return { error: "Ese archivo ya no está en el chat." };
  if (adjunto.enExpediente) return null;

  const contenido = await descargarDocumento(adjunto.storagePath);
  const sha256 = huellaArchivo(contenido);
  const igual = await documentoConHuella(proyectoId, sha256);
  if (igual) {
    await anotarAdjuntoEnExpediente(adjunto.id, igual.id);
    return null;
  }

  const { nombre, mimeType, tamanoBytes } = adjunto;
  const storagePath = rutaDocumento(proyectoId, nombre);
  await subirArchivo(storagePath, contenido, mimeType);
  const { id, versionId } = await crearDocumento({ proyectoId, nombre, mimeType, tamanoBytes, storagePath, sha256, subidoPor: usuarioId });
  await anotarAdjuntoEnExpediente(adjunto.id, id);
  // Como al subirlo a mano: si el evento no sale, el texto se extrae la primera vez que haga falta.
  await inngest
    .send(documentoRegistrado.create({ versionId }))
    .catch((err: unknown) => console.error("adjunto-al-expediente: no se pudo pedir la extracción del texto:", err));
  return null;
}
