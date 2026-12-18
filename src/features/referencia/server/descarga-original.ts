import "server-only";
import { crearUrlDeDescarga, esRutaExterna } from "@/lib/storage";
import { rutaOriginal } from "../originales";
import type { DocumentoReferencia } from "./referencia";

/**
 * URL del archivo original de un documento de la biblioteca. Los del
 * repositorio los sube `pnpm referencia:subir`, los subidos desde la app
 * guardan su ruta en Storage y los archivos oficiales de la ART que superan el
 * tope de 50 MB redirigen directo a su URL oficial.
 */
export async function urlOriginal(doc: DocumentoReferencia) {
  if (doc.subido && esRutaExterna(doc.subido.storagePath) && doc.sincronizacion?.origenUrl) {
    return doc.sincronizacion.origenUrl;
  }
  return crearUrlDeDescarga(doc.subido?.storagePath ?? rutaOriginal(doc), doc.archivo);
}
