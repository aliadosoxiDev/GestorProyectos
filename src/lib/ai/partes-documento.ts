import "server-only";
import type { FilePart, TextPart } from "ai";

/** Un documento del expediente ya descargado de Storage. */
export type DocumentoEntrada = {
  nombre: string;
  mimeType: string;
  contenido: Uint8Array;
};

/** Límite de la API de Anthropic por petición (32 MB), con margen. */
export const MAX_BYTES_POR_PETICION = 30 * 1024 * 1024;

export class ExpedienteDemasiadoGrandeError extends Error {}

/** Lanza si el expediente no cabe en una sola petición al modelo. */
export function verificarTamano(documentos: DocumentoEntrada[], uso: string) {
  const totalBytes = documentos.reduce((acc, d) => acc + d.contenido.byteLength, 0);
  if (totalBytes > MAX_BYTES_POR_PETICION) {
    // TODO(hito 2): partir el expediente en lotes, usar la Files API o leer el texto extraído.
    throw new ExpedienteDemasiadoGrandeError(
      `El expediente pesa ${(totalBytes / 1024 / 1024).toFixed(1)} MB y el máximo para ${uso} es 30 MB.`,
    );
  }
}

/**
 * Convierte un documento en partes de mensaje para el modelo, con un
 * encabezado que lleva su nombre exacto para que el modelo pueda citarlo.
 */
export function aPartes(doc: DocumentoEntrada): Array<TextPart | FilePart> {
  const encabezado: TextPart = { type: "text", text: `--- Documento: ${doc.nombre} (${doc.mimeType}) ---` };

  if (doc.mimeType === "application/pdf" || doc.mimeType.startsWith("image/")) {
    return [encabezado, { type: "file", data: doc.contenido, mediaType: doc.mimeType, filename: doc.nombre }];
  }

  if (doc.mimeType.startsWith("text/") || doc.mimeType === "application/json") {
    return [encabezado, { type: "text", text: new TextDecoder().decode(doc.contenido) }];
  }

  // TODO(hito 2): extraer texto de Word (.docx) y Excel (.xlsx) antes de enviarlos.
  return [
    encabezado,
    {
      type: "text",
      text: "[El sistema aún no puede leer este formato. Trátalo como presente pero no verificable.]",
    },
  ];
}
