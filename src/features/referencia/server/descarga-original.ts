import "server-only";
import { crearUrlDeDescarga } from "@/lib/storage";
import { rutaOriginal } from "../originales";
import type { DocumentoReferencia } from "./referencia";

/**
 * URL firmada del archivo original de un documento de la biblioteca. Los del
 * repositorio los sube `pnpm referencia:subir`, y los subidos desde la app
 * guardan su ruta. Si falta el de esta versión, Storage responde con error y
 * se propaga.
 */
export function urlOriginal(doc: DocumentoReferencia) {
  return crearUrlDeDescarga(doc.subido?.storagePath ?? rutaOriginal(doc), doc.archivo);
}
