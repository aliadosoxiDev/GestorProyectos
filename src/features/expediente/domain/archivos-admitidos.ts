import { EXTENSIONES_CAPA, MIME_CAPA } from "@/lib/capas-mapa";
import { extensionArchivo, MIME_POR_EXTENSION_HOJA, MIMES_HOJA_CALCULO } from "@/lib/hojas-calculo";

/** Qué archivos admite el expediente: tipos, extensiones y tamaño máximo. */
export const MAX_TAMANO_DOCUMENTO = 50 * 1024 * 1024; // 50 MB

export const TIPOS_PERMITIDOS = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ...MIMES_HOJA_CALCULO,
  // El .zip de una capa de mapa, que arma el navegador al subir sus archivos (`empaquetarCapas`).
  MIME_CAPA,
] as const;

/** Tipo que corresponde a cada extensión admitida. */
const MIME_POR_EXTENSION: Record<string, (typeof TIPOS_PERMITIDOS)[number]> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ...MIME_POR_EXTENSION_HOJA,
};

/** Lo que admite el selector de archivos: tipos y extensiones, porque no todo sistema reconoce el tipo de un .xlsb o un .md. */
export const ACEPTA_DOCUMENTOS = [
  ...TIPOS_PERMITIDOS,
  ...[...Object.keys(MIME_POR_EXTENSION), ...EXTENSIONES_CAPA.filter((e) => e !== "shp.xml")].map((e) => `.${e}`),
].join(",");

/**
 * Tipo con que se valida y se guarda un archivo. El navegador lo deja vacío o
 * genérico con extensiones que el sistema no conoce (.xlsb, .xlsm o .md en
 * algunos equipos), así que en ese caso se deduce de la extensión.
 */
export function tipoDeArchivo(nombre: string, tipo: string): string {
  if ((TIPOS_PERMITIDOS as readonly string[]).includes(tipo)) return tipo;
  return MIME_POR_EXTENSION[extensionArchivo(nombre)] ?? tipo;
}
