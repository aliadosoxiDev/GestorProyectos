import "server-only";
import { createHash } from "node:crypto";
import type { EstadoTexto } from "@/db/schema";
import { decodificarTexto } from "@/lib/texto";
import { resumirCsv } from "./partes-documento";
import { MIME_EXCEL, MIME_WORD, textoDeExcel, textoDeWord } from "./texto-office";
import { leerPdf } from "./texto-pdf";

/**
 * Versión del extractor. Súbela cuando cambie lo que produce (un lector nuevo,
 * otro formato de tablas): los textos guardados con una versión anterior se
 * vuelven a extraer la próxima vez que la IA los necesite.
 */
export const VERSION_EXTRACCION = 2;

/**
 * SHA-256 del archivo, en hexadecimal: la misma huella que guarda
 * `pnpm referencia:extraer` en el índice de la biblioteca.
 */
export function huellaArchivo(contenido: Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

/** Lo que se sabe de un documento sin volver a abrirlo. */
export type TextoExtraido = {
  estado: EstadoTexto;
  /** Páginas de un PDF. 0 en otros formatos o si no se pudo abrir. */
  paginas: number;
  /** Texto para el modelo (resumen en un CSV). Null si no hay. */
  texto: string | null;
};

export const esPdf = (mimeType: string) => mimeType === "application/pdf";
export const esImagen = (mimeType: string) => mimeType.startsWith("image/");
const esCsv = (nombre: string, mimeType: string) => mimeType === "text/csv" || nombre.toLowerCase().endsWith(".csv");

/** Postgres no guarda el carácter NUL en una columna `text`, y algunos PDF y TXT lo traen. */
const sinNulos = (texto: string) => texto.replaceAll("\u0000", "");

/**
 * Extrae el texto de un documento. Nunca lanza: un archivo que no se puede
 * abrir queda como `danado` y no tumba el expediente.
 */
export async function extraerTexto(doc: { nombre: string; mimeType: string; contenido: Uint8Array }): Promise<TextoExtraido> {
  const { nombre, mimeType, contenido } = doc;
  const conTexto = (texto: string): TextoExtraido => ({ estado: "texto", paginas: 0, texto: sinNulos(texto) });
  try {
    if (esImagen(mimeType)) return { estado: "sin_texto", paginas: 0, texto: null };
    if (esPdf(mimeType)) {
      const { paginas, texto } = await leerPdf(contenido);
      return texto ? { estado: "texto", paginas, texto: sinNulos(texto) } : { estado: "sin_texto", paginas, texto: null };
    }
    if (esCsv(nombre, mimeType)) return conTexto(resumirCsv(decodificarTexto(contenido)));
    if (mimeType.startsWith("text/") || mimeType === "application/json") {
      return conTexto(decodificarTexto(contenido));
    }
    if (mimeType === MIME_WORD) return conTexto(await textoDeWord(contenido));
    if (mimeType === MIME_EXCEL) return conTexto(textoDeExcel(contenido));
    return { estado: "no_legible", paginas: 0, texto: null };
  } catch (err) {
    console.error(`extraer-texto: no se pudo leer ${nombre}:`, err);
    return { estado: "danado", paginas: 0, texto: null };
  }
}
