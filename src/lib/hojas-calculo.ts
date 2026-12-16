/**
 * Formatos de hoja de cálculo que SheetJS sabe leer, por extensión. Además del
 * .xlsx entran los libros con macros (.xlsm), binarios (.xlsb), el Excel 97-2003
 * (.xls), las plantillas y el de LibreOffice (.ods): todos se leen igual.
 */
export const MIME_POR_EXTENSION_HOJA = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  xlsb: "application/vnd.ms-excel.sheet.binary.macroEnabled.12",
  xls: "application/vnd.ms-excel",
  xltx: "application/vnd.openxmlformats-officedocument.spreadsheetml.template",
  xltm: "application/vnd.ms-excel.template.macroEnabled.12",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
} as const;

export const MIMES_HOJA_CALCULO = Object.values(MIME_POR_EXTENSION_HOJA);

const EXTENSIONES_HOJA = new Set(Object.keys(MIME_POR_EXTENSION_HOJA));

/** Extensión en minúsculas y sin punto. */
export function extensionArchivo(nombre: string): string {
  const i = nombre.lastIndexOf(".");
  return i >= 0 ? nombre.slice(i + 1).toLowerCase() : "";
}

/** True si el archivo es una hoja de cálculo, por su tipo o por su extensión. */
export function esHojaDeCalculo(mimeType: string | null | undefined, nombre = ""): boolean {
  return (MIMES_HOJA_CALCULO as readonly string[]).includes(mimeType ?? "") || EXTENSIONES_HOJA.has(extensionArchivo(nombre));
}
