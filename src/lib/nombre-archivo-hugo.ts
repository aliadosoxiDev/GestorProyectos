/**
 * Forma de las rutas de los documentos que genera Hugo, compartida por la
 * validación del servidor y por la vista previa del cliente para que no se
 * desincronicen.
 */

/** `personal` o el id del proyecto. */
export const CARPETA_ARCHIVO_HUGO = String.raw`personal|[0-9a-f-]{36}`;

/** `<uuid>-<nombre>.pdf|docx|xlsx|xlsm|png`: el UUID lo hace único y lo comparten los formatos de una misma llamada. */
export const NOMBRE_ARCHIVO_HUGO = String.raw`[0-9a-f-]{36}-[a-z0-9-]{1,80}\.(?:pdf|docx|xlsx|xlsm|png)`;

/** Deja sitio para un «-2» sin pasar de los 80 de NOMBRE_ARCHIVO_HUGO. */
const MAX_NOMBRE = 76;

/**
 * El nombre de una descarga a partir de su título. Uno muy largo se corta y termina con una marca de lo que se cortó:
 * «Dotación ... del municipio de Salento» y «... de Circasia» quedaban iguales y uno tapaba al otro.
 */
export function nombreDescargable(titulo: string): string {
  const limpio = titulo.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (limpio.length <= MAX_NOMBRE) return limpio;
  let marca = 0;
  for (const letra of limpio) marca = (Math.imul(marca, 31) + letra.charCodeAt(0)) >>> 0;
  return `${limpio.slice(0, MAX_NOMBRE - 6).replace(/-+$/, "")}-${marca.toString(36).padStart(5, "0").slice(-5)}`;
}
