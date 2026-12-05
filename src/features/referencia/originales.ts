/**
 * Dónde vive en Storage el archivo original de un documento de la biblioteca.
 * La ruta lleva la huella del archivo: una versión nueva queda junto a la
 * anterior y el índice apunta siempre a la que se extrajo. Lo usan la app y
 * `pnpm referencia:subir`, así que no importa nada de servidor.
 */
export function rutaOriginal({ sha256, archivo }: { sha256: string; archivo: string }) {
  const extension = archivo.slice(archivo.lastIndexOf(".")).toLowerCase();
  return `referencia/${sha256}${extension}`;
}
