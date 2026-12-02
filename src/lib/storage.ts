import "server-only";
import { env } from "@/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Operaciones sobre el bucket privado de documentos. Usa la llave secreta,
 * así que quien llame debe haber validado la sesión antes.
 */
const bucket = () => createAdminClient().storage.from(env.SUPABASE_STORAGE_BUCKET);

/** Ruta única dentro del bucket: `<proyectoId>/<uuid>-<nombre saneado>`. */
export function rutaDocumento(proyectoId: string, nombre: string) {
  const limpio = nombre.normalize("NFD").replace(/[^\w.\-]+/g, "_");
  return `${proyectoId}/${crypto.randomUUID()}-${limpio}`;
}

/** URL firmada para que el navegador suba el archivo directo a Storage. */
export async function crearUrlDeSubida(storagePath: string) {
  const { data, error } = await bucket().createSignedUploadUrl(storagePath);
  if (error) throw new Error(`No se pudo preparar la subida: ${error.message}`);
  return { bucket: env.SUPABASE_STORAGE_BUCKET, storagePath: data.path, token: data.token };
}

export async function descargarDocumento(storagePath: string) {
  const { data, error } = await bucket().download(storagePath);
  if (error) throw new Error(`No se pudo descargar ${storagePath}: ${error.message}`);
  return new Uint8Array(await data.arrayBuffer());
}

export async function eliminarArchivos(storagePaths: string[]) {
  const { error } = await bucket().remove(storagePaths);
  if (error) throw new Error(`No se pudieron borrar los archivos: ${error.message}`);
}
