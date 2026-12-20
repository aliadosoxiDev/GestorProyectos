import "server-only";
import { createHash } from "node:crypto";
import { rutaMiniatura } from "@/lib/storage";
import type { DocumentoReferencia } from "./referencia";

/** La URL del navegador cambia también si cambia el título o el dibujo de la miniatura. */
export function versionVista(doc: DocumentoReferencia) {
  const { storagePath, mimeType, estado } = doc.subido;
  return createHash("sha256")
    .update(JSON.stringify([rutaMiniatura(storagePath), doc.sha256, doc.titulo, doc.archivo, mimeType, estado]))
    .digest("hex").slice(0, 20);
}

/** Una URL antigua o sin versión puede apuntar a otro original en la siguiente visita. */
export function respuestaVersionada(req: Request, doc: DocumentoReferencia, respuesta: Response) {
  if (respuesta.ok && new URL(req.url).searchParams.get("v") !== versionVista(doc)) {
    respuesta.headers.set("Cache-Control", "private, max-age=300");
  }
  return respuesta;
}
