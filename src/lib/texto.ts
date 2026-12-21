const DECODIFICADOR_UTF8 = new TextDecoder("utf-8", { fatal: true });
const DECODIFICADOR_WINDOWS = new TextDecoder("windows-1252");

/** Decodifica texto en UTF-8 y usa Windows-1252 si trae bytes heredados (p. ej. CSV de Excel). */
export function decodificarTexto(bytes: Uint8Array): string {
  try {
    return DECODIFICADOR_UTF8.decode(bytes);
  } catch {
    return DECODIFICADOR_WINDOWS.decode(bytes);
  }
}

/**
 * Reemplaza rayas largas y semirrayas por puntuación natural en español:
 * celdas solo con raya pasan a guion, rangos numéricos a guion, incisos entre
 * rayas a paréntesis, códigos al inicio de línea a dos puntos y el resto a coma.
 */
export function sinRayas(texto: string): string {
  if (/^\s*[–—]\s*$/.test(texto)) return "-";
  return texto
    .replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2")
    .replace(/(\s)[–—]\s*([^–—\n()]+?)\s*[–—](?=[,.;:!?)]|\s|$)/g, "$1($2)")
    .replace(/^\s*[–—]\s*/gm, "")
    .replace(/\s*[–—]\s*$/gm, "")
    .replace(/^(\s*\*{0,2}\d{4,}\*{0,2})\s*[–—]\s*/gm, "$1: ")
    .replace(/\s*[–—]\s*([,.;:!?])/g, "$1")
    .replace(/([,.;:!?])\s*[–—]\s*/g, "$1 ")
    .replace(/\s*[–—]\s*/g, ", ");
}
