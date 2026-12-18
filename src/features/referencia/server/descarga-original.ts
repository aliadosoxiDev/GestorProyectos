import "server-only";
import { crearUrlDeDescarga, descargarDocumento, esRutaExterna } from "@/lib/storage";
import type { DocumentoReferencia } from "./referencia";

/**
 * URL del archivo original de un documento de la biblioteca: el de Storage, o
 * la URL oficial en los archivos de la ART que superan el tope de 50 MB del
 * bucket.
 */
export async function urlOriginal(doc: DocumentoReferencia) {
  if (esRutaExterna(doc.subido.storagePath) && doc.sincronizacion?.origenUrl) {
    return doc.sincronizacion.origenUrl;
  }
  return crearUrlDeDescarga(doc.subido.storagePath, doc.archivo);
}

/**
 * Los bytes del original, para llenar un formato o una plantilla. Los que
 * superan el tope del bucket no se guardan en Storage: se piden a la ART.
 */
export async function descargarOriginal(doc: DocumentoReferencia): Promise<Uint8Array> {
  if (!esRutaExterna(doc.subido.storagePath)) return descargarDocumento(doc.subido.storagePath);
  const url = doc.sincronizacion?.origenUrl;
  if (!url) throw new Error(`El original de ${doc.id} no está en Storage ni tiene URL de origen`);
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`La ART respondió ${res.status} al descargar ${doc.archivo}`);
  return new Uint8Array(await res.arrayBuffer());
}
