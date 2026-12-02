/** Tamaño legible de un archivo: KB hasta 1 MB, luego MB con un decimal. */
export function formatoTamano(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}
