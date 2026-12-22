/** Días que se conservan los archivos subidos antes de crear el proyecto, desde la última subida. */
export const DIAS_BORRADOR = 7;

/**
 * Si los archivos de un borrador ya se pueden borrar. Cuenta la subida más
 * reciente: agregar un archivo renueva el plazo de todos. Sin fechas no vence.
 * La usan la limpieza diaria y el navegador al retomar, para que coincidan.
 */
export function borradorVencido(subidas: readonly number[], ahora: number): boolean {
  if (subidas.length === 0) return false;
  const ultima = subidas.reduce((a, b) => Math.max(a, b));
  return ahora - ultima >= DIAS_BORRADOR * 24 * 60 * 60_000;
}
