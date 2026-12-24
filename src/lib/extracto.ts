/** Un pedazo de un extracto. `coincide` si es lo que se buscó. */
export type TrozoExtracto = { texto: string; coincide: boolean };

/** Letras de un extracto: unas dos líneas de la lista. */
const LARGO = 180;
/** Letras de contexto antes de la primera coincidencia. */
const ANTES = 40;

/** Sin tildes ni mayúsculas y con el mismo largo, para que las posiciones sirvan en el original. */
const plano = (s: string) => s.replace(/[^\x00-\x7f]/g, (c) => c.normalize("NFD")[0]).toLowerCase();

/**
 * El pedazo del texto donde aparecen más de los términos buscados, en una sola
 * línea y sin cortar palabras. Un término también cuenta como comienzo de una
 * palabra: "sede" encuentra "sedes". Si ninguno aparece así, vale dentro de
 * una palabra, y si tampoco, sale el comienzo. Va en trozos, con las
 * coincidencias marcadas para resaltarlas.
 */
export function extracto(texto: string, terminos: readonly string[]): TrozoExtracto[] {
  const linea = texto.normalize("NFC").replace(/^\[Página \d+\][ \t]*$/gm, " ").replace(/\s+/g, " ")
    // Las celdas vacías de una tabla no dicen nada.
    .replace(/\|(?: ?\|)+/g, "|").trim();
  const buscable = plano(linea);
  const todas = terminos.filter(Boolean).flatMap((t) => {
    const buscado = plano(t.normalize("NFC")).replace(/\s+/g, " ");
    const lista: { termino: string; en: number; hasta: number; alInicio: boolean }[] = [];
    for (let en = buscable.indexOf(buscado); en >= 0; en = buscable.indexOf(buscado, en + buscado.length)) {
      const fin = en + buscado.length;
      // El término va en singular: la marca incluye el plural.
      const plural = /^e?s(?![a-z0-9])/.exec(buscable.slice(fin, fin + 3))?.[0].length ?? 0;
      lista.push({ termino: t, en, hasta: fin + plural, alInicio: en === 0 || !/[a-z0-9]/.test(buscable[en - 1]) });
    }
    return lista;
  }).sort((a, b) => a.en - b.en);
  const iniciales = todas.filter((a) => a.alInicio);
  const apariciones = iniciales.length ? iniciales : todas;

  let centro = 0;
  let mejor = 0;
  for (const { en } of apariciones) {
    const cerca = new Set(apariciones.filter((a) => a.en >= en && a.en < en + LARGO - ANTES).map((a) => a.termino)).size;
    if (cerca > mejor) [centro, mejor] = [en, cerca];
  }

  let inicio = Math.max(0, centro - ANTES);
  if (inicio > 0) {
    const espacio = linea.indexOf(" ", inicio);
    inicio = espacio >= 0 && espacio < centro ? espacio + 1 : centro;
  }
  let fin = Math.min(linea.length, inicio + LARGO);
  if (fin < linea.length) {
    const espacio = linea.lastIndexOf(" ", fin);
    if (espacio > centro) fin = espacio;
  }

  const trozos: TrozoExtracto[] = [];
  const agregar = (texto: string, coincide: boolean) => {
    if (texto) trozos.push({ texto, coincide });
  };
  let desde = inicio;
  if (inicio > 0) agregar("…", false);
  for (const a of apariciones) {
    if (a.en < desde || a.en >= fin) continue;
    const hasta = Math.min(a.hasta, fin);
    agregar(linea.slice(desde, a.en), false);
    agregar(linea.slice(a.en, hasta), true);
    desde = hasta;
  }
  agregar(linea.slice(desde, fin), false);
  if (fin < linea.length) agregar("…", false);
  return trozos;
}
