/**
 * Días hábiles en Colombia: de lunes a viernes sin festivos. Los festivos
 * siguen la Ley 51 de 1983 (Ley Emiliani): unos son fijos, otros se corren al
 * lunes siguiente y los de Semana Santa dependen de la Pascua.
 *
 * Las fechas son días civiles en UTC (`AAAA-MM-DD` a medianoche UTC): así no
 * cambian con la zona horaria del servidor.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

/** Medianoche UTC del día. */
export const dia = (anio: number, mes: number, diaDelMes: number) => new Date(Date.UTC(anio, mes - 1, diaDelMes));

const sumarDias = (fecha: Date, dias: number) => new Date(fecha.getTime() + dias * DIA_MS);

const clave = (fecha: Date) => fecha.toISOString().slice(0, 10);

/** Día civil en Colombia (UTC-5, sin horario de verano) de un instante. */
export function diaEnColombia(instante: Date): Date {
  const local = new Date(instante.getTime() - 5 * 60 * 60 * 1000);
  return dia(local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate());
}

/** Domingo de Pascua (algoritmo de Meeus/Jones/Butcher, calendario gregoriano). */
export function domingoDePascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const diaDelMes = ((h + l - 7 * m + 114) % 31) + 1;
  return dia(anio, mes, diaDelMes);
}

/** Si no cae en lunes, pasa al lunes siguiente. */
function alLunes(fecha: Date): Date {
  const diaSemana = fecha.getUTCDay(); // 0 domingo, 1 lunes
  return diaSemana === 1 ? fecha : sumarDias(fecha, (8 - diaSemana) % 7);
}

const cacheFestivos = new Map<number, Set<string>>();

/** Festivos de un año como `AAAA-MM-DD`. */
export function festivos(anio: number): Set<string> {
  const guardados = cacheFestivos.get(anio);
  if (guardados) return guardados;

  const pascua = domingoDePascua(anio);
  const fechas = [
    // Fijos
    dia(anio, 1, 1),
    dia(anio, 5, 1),
    dia(anio, 7, 20),
    dia(anio, 8, 7),
    dia(anio, 12, 8),
    dia(anio, 12, 25),
    // Se corren al lunes
    alLunes(dia(anio, 1, 6)),
    alLunes(dia(anio, 3, 19)),
    alLunes(dia(anio, 6, 29)),
    alLunes(dia(anio, 8, 15)),
    alLunes(dia(anio, 10, 12)),
    alLunes(dia(anio, 11, 1)),
    alLunes(dia(anio, 11, 11)),
    // Según la Pascua: jueves y viernes santos, y Ascensión, Corpus Christi y
    // Sagrado Corazón ya corridos al lunes.
    sumarDias(pascua, -3),
    sumarDias(pascua, -2),
    sumarDias(pascua, 43),
    sumarDias(pascua, 64),
    sumarDias(pascua, 71),
  ];
  const conjunto = new Set(fechas.map(clave));
  cacheFestivos.set(anio, conjunto);
  return conjunto;
}

export function esDiaHabil(fecha: Date): boolean {
  const diaSemana = fecha.getUTCDay();
  return diaSemana !== 0 && diaSemana !== 6 && !festivos(fecha.getUTCFullYear()).has(clave(fecha));
}

/**
 * El día en que vence un plazo de `dias` días hábiles que empieza a contar al
 * día siguiente de `desde` (como "dentro de los N días hábiles siguientes").
 */
export function sumarDiasHabiles(desde: Date, dias: number): Date {
  let fecha = desde;
  let contados = 0;
  while (contados < dias) {
    fecha = sumarDias(fecha, 1);
    if (esDiaHabil(fecha)) contados++;
  }
  return fecha;
}

/** Días hábiles entre dos fechas, sin contar `desde` y contando `hasta`. Negativo si `hasta` es anterior. */
export function diasHabilesEntre(desde: Date, hasta: Date): number {
  if (hasta.getTime() < desde.getTime()) return -diasHabilesEntre(hasta, desde);
  let fecha = desde;
  let contados = 0;
  while (fecha.getTime() < hasta.getTime()) {
    fecha = sumarDias(fecha, 1);
    if (esDiaHabil(fecha)) contados++;
  }
  return contados;
}
