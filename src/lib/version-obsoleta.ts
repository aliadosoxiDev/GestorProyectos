import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * Aviso para una pestaña abierta antes de un deploy: sus Server Actions ya no
 * existen en el servidor y ninguna llamada va a funcionar hasta recargar.
 */
export const AVISO_VERSION_NUEVA = "Se publicó una versión nueva de la aplicación. Recarga la página y vuelve a subir los archivos.";

/** Si el error es de una Server Action que el servidor no reconoce (versión anterior de la página). */
export function esVersionObsoleta(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error);
}
