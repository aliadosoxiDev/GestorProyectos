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

/** "hoy", "ayer" o día y mes cortos, según el día en Colombia. */
export function formatoDiaRelativo(fecha: Date | string, ahora = new Date()) {
  const dia = (f: Date | string) => Math.floor((new Date(f).getTime() - 5 * 60 * 60 * 1000) / 86_400_000);
  const dias = dia(ahora) - dia(fecha);
  if (dias === 0) return "hoy";
  if (dias === 1) return "ayer";
  return formatoFechaCorta(fecha);
}

/** Día, mes y hora en hora de Colombia ("17 dic, 7:36 p. m."), sin depender de ICU. */
export function formatoFechaHoraCorta(fecha: Date | string) {
  const bogota = new Date(new Date(fecha).getTime() - 5 * 60 * 60 * 1000);
  const horas24 = bogota.getUTCHours();
  const periodo = horas24 >= 12 ? "p. m." : "a. m.";
  const horas12 = horas24 % 12 || 12;
  const minutos = String(bogota.getUTCMinutes()).padStart(2, "0");
  return `${bogota.getUTCDate()} ${MESES[bogota.getUTCMonth()]}, ${horas12}:${minutos} ${periodo}`;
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
