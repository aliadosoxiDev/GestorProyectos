/** Tamaño legible de un archivo: KB hasta 1 MB, luego MB con un decimal. */
export function formatoTamano(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Día y mes cortos en hora de Colombia ("2 dic"). A mano y no con
 * `Intl.DateTimeFormat`: Node y cada navegador traen datos ICU distintos
 * ("dic" frente a "dic.") y la diferencia rompe la hidratación.
 */
export function formatoFechaCorta(fecha: Date | string) {
  const bogota = new Date(new Date(fecha).getTime() - 5 * 60 * 60 * 1000);
  return `${bogota.getUTCDate()} ${MESES[bogota.getUTCMonth()]}`;
}

/**
 * Día civil guardado a medianoche UTC ("29 dic"), como las fechas de los
 * plazos. Sin restar la hora de Colombia, que lo correría al día anterior.
 */
export function formatoDiaCorto(fecha: Date) {
  return `${fecha.getUTCDate()} ${MESES[fecha.getUTCMonth()]}`;
}

/** "Problema central", "Problema central y Causa 2", "Nombre, Resumen y Causa 2". */
export function enumerar(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}
