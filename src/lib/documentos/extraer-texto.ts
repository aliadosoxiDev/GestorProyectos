import "server-only";
import { createHash } from "node:crypto";
import type { EstadoTexto } from "@/db/schema";
import { decodificarTexto } from "@/lib/texto";
import { resumirCsv } from "./resumir-csv";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { MIME_CAPA } from "@/lib/capas-mapa";
import { MIME_WORD, textoDeExcel, textoDeWord } from "./texto-office";
import { MIME_POWERPOINT, textoDePresentacion } from "./pptx";
import { leerPdf } from "./texto-pdf";
import { textoDeShapefile } from "./texto-shapefile";

/**
 * Versión del extractor. Súbela cuando cambie lo que produce (un lector nuevo,
 * otro formato de tablas): los textos guardados con una versión anterior se
 * vuelven a extraer la próxima vez que la IA los necesite.
 *
 * 3: OCR con Claude de PDF escaneados e imágenes cuando el proveedor no lee archivos.
 */
export const VERSION_EXTRACCION = 3;

/**
 * SHA-256 del archivo, en hexadecimal: la huella con que la biblioteca
 * reconoce un original y el expediente un documento de referencia.
 */
export function huellaArchivo(contenido: Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

/** Lo que se sabe de un documento sin volver a abrirlo. */
export type TextoExtraido = {
  estado: EstadoTexto;
  /** Páginas de un PDF o diapositivas de una presentación. 0 en otros formatos o si no se pudo abrir. */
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
 * OCR con Claude si está disponible (`ocrDisponible`). Si falla o no hay OCR,
 * null: el documento queda `sin_texto` y va al modelo como archivo o con un aviso.
 */
async function conOcr(nombre: string, transcribir: (ocr: typeof import("@/lib/ai/ocr")) => Promise<string>): Promise<string | null> {
  // Import diferido: el OCR lee `env`, y extraer texto de un Word o un PDF con
  // texto no lo necesita (ni en los tests, que corren sin variables de entorno).
  const ocr = await import("@/lib/ai/ocr");
  if (!ocr.ocrDisponible()) return null;
  try {
    return (await transcribir(ocr)) || null;
  } catch (err) {
    console.error(`extraer-texto: falló el OCR de ${nombre}:`, err);
    return null;
  }
}

/**
 * Extrae el texto de un documento. Nunca lanza: un archivo que no se puede
 * abrir queda como `danado` y no tumba el expediente.
 */
export async function extraerTexto(doc: { nombre: string; mimeType: string; contenido: Uint8Array }): Promise<TextoExtraido> {
  const { nombre, mimeType, contenido } = doc;
  const conTexto = (texto: string): TextoExtraido => ({ estado: "texto", paginas: 0, texto: sinNulos(texto) });
  try {
    if (esImagen(mimeType)) {
      const texto = await conOcr(nombre, (ocr) => ocr.transcribirImagen(contenido, mimeType));
      return texto ? conTexto(texto) : { estado: "sin_texto", paginas: 0, texto: null };
    }
    if (esPdf(mimeType)) {
      const leido = await leerPdf(contenido);
      const { paginas } = leido;
      const texto = leido.texto ?? (await conOcr(nombre, (ocr) => ocr.transcribirPdf(contenido, paginas)));
      return texto ? { estado: "texto", paginas, texto: sinNulos(texto) } : { estado: "sin_texto", paginas, texto: null };
    }
    if (esCsv(nombre, mimeType)) return conTexto(resumirCsv(decodificarTexto(contenido)));
    if (mimeType.startsWith("text/") || mimeType === "application/json") {
      return conTexto(decodificarTexto(contenido));
    }
    if (mimeType === MIME_WORD) return conTexto(await textoDeWord(contenido));
    if (esHojaDeCalculo(mimeType, nombre)) return conTexto(textoDeExcel(contenido));
    if (mimeType === MIME_POWERPOINT) {
      // Ningún proveedor recibe el .pptx como archivo: sus imágenes se transcriben siempre que haya llave.
      const ocr = await import("@/lib/ai/ocr");
      const { paginas, texto } = await textoDePresentacion(contenido, ocr.hayLlaveOcr() ? ocr.transcribirImagen : null);
      return texto ? { estado: "texto", paginas, texto: sinNulos(texto) } : { estado: "sin_texto", paginas, texto: null };
    }
    if (mimeType === MIME_CAPA) return conTexto(await textoDeShapefile(contenido));
    return { estado: "no_legible", paginas: 0, texto: null };
  } catch (err) {
    console.error(`extraer-texto: no se pudo leer ${nombre}:`, err);
    return { estado: "danado", paginas: 0, texto: null };
  }
}
