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
