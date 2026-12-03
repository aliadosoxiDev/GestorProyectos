import "server-only";
import type { FilePart, TextPart } from "ai";
import { MIME_EXCEL, MIME_WORD, textoDeExcel, textoDeWord } from "./texto-office";

/** Un documento del expediente ya descargado de Storage. */
export type DocumentoEntrada = {
  nombre: string;
  mimeType: string;
  contenido: Uint8Array;
};

/** Límite de la API de Anthropic por petición (32 MB), con margen. */
export const MAX_BYTES_POR_PETICION = 30 * 1024 * 1024;

/**
 * Máximo de caracteres que se envían de un documento de texto (TXT, JSON).
 * Unos 15K tokens: basta para que el modelo vea estructura y contenido sin que
 * un archivo de datos llene la ventana de contexto.
 */
export const MAX_CARACTERES_TEXTO = 50_000;

/**
 * Máximo de caracteres de un Word o un Excel. Más alto que el de un TXT: un
 * documento técnico completo es lo que el evaluador tiene que leer, y sus
 * últimas secciones (riesgos, sostenibilidad, indicadores) son requisitos.
 * Unos 80K tokens.
 */
export const MAX_CARACTERES_OFFICE = 300_000;

/** Filas de muestra que se envían de un CSV, además del encabezado. */
export const FILAS_MUESTRA_CSV = 50;

export class ExpedienteDemasiadoGrandeError extends Error {}

/**
 * Si el proveedor rechazó la petición porque el prompt no cabe en la ventana
 * de contexto, devuelve un `ExpedienteDemasiadoGrandeError` con un mensaje
 * legible. Reintentar no sirve: el expediente seguiría igual de grande.
 */
export function errorDeContexto(err: unknown, uso: string): ExpedienteDemasiadoGrandeError | null {
  const mensaje = err instanceof Error ? err.message : String(err);
  if (!/context window|prompt is too long|maximum input tokens|context length/i.test(mensaje)) return null;
  return new ExpedienteDemasiadoGrandeError(
    `El expediente no cabe en ${uso}: los documentos superan lo que el modelo puede leer de una vez. ` +
      `Quita o divide los archivos más pesados y vuelve a intentarlo.`,
  );
}

const formatoNumero = (n: number) => n.toLocaleString("es-CO");

/** Corta un texto largo en el último salto de línea antes del límite. */
export function recortarTexto(texto: string, max = MAX_CARACTERES_TEXTO): string {
  if (texto.length <= max) return texto;
  const salto = texto.lastIndexOf("\n", max);
  const corte = salto > max / 2 ? salto : max;
  const lineas = texto.split("\n").length;
  const lineasMostradas = texto.slice(0, corte).split("\n").length;
  return (
    `${texto.slice(0, corte)}\n` +
    `[Documento recortado: se muestran ${formatoNumero(lineasMostradas)} de ${formatoNumero(lineas)} líneas ` +
    `(${formatoNumero(corte)} de ${formatoNumero(texto.length)} caracteres). ` +
    `Evalúalo con esta muestra y no supongas el contenido del resto.]`
  );
}

/**
 * Resume un CSV: filas, columnas y una muestra de las primeras filas. El
 * modelo necesita saber qué datos trae el archivo, no leer cada registro.
 */
export function resumirCsv(texto: string, filasMuestra = FILAS_MUESTRA_CSV): string {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  while (lineas.length > 0 && lineas.at(-1)!.trim() === "") lineas.pop();
  const [encabezado = "", ...filas] = lineas;
  if (filas.length <= filasMuestra) return recortarTexto(lineas.join("\n"));

  const separador = [",", ";", "\t"].reduce((a, b) => (encabezado.split(b).length > encabezado.split(a).length ? b : a));
  const columnas = encabezado.split(separador).map((c) => c.trim().replace(/^"|"$/g, ""));
  const muestra = [encabezado, ...filas.slice(0, filasMuestra)].join("\n");
  return (
    `[Resumen del CSV: ${formatoNumero(filas.length)} filas de datos y ${columnas.length} columnas ` +
    `(${columnas.join(", ")}). Se muestran el encabezado y las primeras ${filasMuestra} filas. ` +
    `No supongas el contenido de las filas restantes.]\n` +
    recortarTexto(muestra)
  );
}

const esCsv = (doc: DocumentoEntrada) =>
  doc.mimeType === "text/csv" || doc.nombre.toLowerCase().endsWith(".csv");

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

const NO_LEGIBLE = "[El sistema aún no puede leer este formato. Trátalo como presente pero no verificable.]";

/** Extrae el texto de un documento que el modelo no recibe como archivo. Null si el formato no se lee. */
async function textoDe(doc: DocumentoEntrada): Promise<string | null> {
  if (esCsv(doc)) return resumirCsv(new TextDecoder().decode(doc.contenido));
  if (doc.mimeType.startsWith("text/") || doc.mimeType === "application/json") {
    return recortarTexto(new TextDecoder().decode(doc.contenido));
  }
  if (doc.mimeType === MIME_WORD) return recortarTexto(await textoDeWord(doc.contenido), MAX_CARACTERES_OFFICE);
  if (doc.mimeType === MIME_EXCEL) return recortarTexto(textoDeExcel(doc.contenido), MAX_CARACTERES_OFFICE);
  return null;
}

/**
 * Convierte un documento en partes de mensaje para el modelo, con un
 * encabezado que lleva su nombre exacto para que el modelo pueda citarlo.
 * Un archivo dañado no tumba la evaluación: se marca como no legible.
 */
export async function aPartes(doc: DocumentoEntrada): Promise<Array<TextPart | FilePart>> {
  const encabezado: TextPart = { type: "text", text: `--- Documento: ${doc.nombre} (${doc.mimeType}) ---` };

  if (doc.mimeType === "application/pdf" || doc.mimeType.startsWith("image/")) {
    return [encabezado, { type: "file", data: doc.contenido, mediaType: doc.mimeType, filename: doc.nombre }];
  }

  try {
    const texto = await textoDe(doc);
    return [encabezado, { type: "text", text: texto ?? NO_LEGIBLE }];
  } catch (err) {
    console.error(`aPartes: no se pudo leer ${doc.nombre}:`, err);
    return [
      encabezado,
      { type: "text", text: "[El archivo está dañado o no se pudo leer. Trátalo como presente pero no verificable.]" },
    ];
  }
}

/** Todas las partes del expediente, en el orden de los documentos. */
export async function partesDeExpediente(documentos: DocumentoEntrada[]): Promise<Array<TextPart | FilePart>> {
  return (await Promise.all(documentos.map(aPartes))).flat();
}
