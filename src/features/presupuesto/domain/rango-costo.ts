/**
 * Lee el rango del costo estimado de la ficha (`costoEstimado.rango`), que el
 * agente de ideación escribe como texto libre: "Entre $1.200 y $1.800
 * millones", "COP 1.500.000.000 a 2.000.000.000", "2,5 a 3 mil millones".
 * Devuelve null si no encuentra cifras: sin rango no hay con qué comparar y
 * no se alerta.
 */

export type RangoCosto = { min: number; max: number };

const UNIDADES: [RegExp, number][] = [
  [/^\s*(?:mil\s+millones|millardos?)\b/i, 1e9],
  [/^\s*(?:millones|millón|millon|mm)(?![a-záéíóúñ])/i, 1e6],
  [/^\s*mil\b/i, 1e3],
];

const CIFRA = /\d+(?:[.,]\d+)*/g;

/**
 * Número con separadores de Colombia o de Estados Unidos. Un separador seguido
 * de exactamente 3 dígitos es de miles ("1.200", "1,200"); si no, es decimal
 * ("2,5", "1.5").
 */
export function leerNumero(texto: string): number {
  const partes = texto.split(/[.,]/);
  if (partes.length === 1) return Number(texto);
  const ultima = partes[partes.length - 1];
  const separadores = texto.match(/[.,]/g) ?? [];
  const mismoSeparador = separadores.every((s) => s === separadores[0]);
  if (ultima.length === 3 && (mismoSeparador || partes.length > 2)) {
    // Si los separadores son distintos ("1.234,567"), el último es el decimal.
    if (!mismoSeparador) return Number(`${partes.slice(0, -1).join("")}.${ultima}`);
    return Number(partes.join(""));
  }
  return Number(`${partes.slice(0, -1).join("")}.${ultima}`);
}

export function leerRangoCosto(texto: string | null | undefined): RangoCosto | null {
  if (!texto) return null;
  const cifras: { valor: number; multiplicador: number | null }[] = [];
  for (const m of texto.matchAll(CIFRA)) {
    const despues = texto.slice(m.index + m[0].length);
    if (/^\s*%/.test(despues)) continue;
    const multiplicador = UNIDADES.find(([re]) => re.test(despues))?.[1] ?? null;
    // Un año suelto ("precios de 2026") no es una cifra del costo.
    if (multiplicador === null && /^(19|20)\d\d$/.test(m[0])) continue;
    cifras.push({ valor: leerNumero(m[0]), multiplicador });
  }
  if (cifras.length === 0) return null;

  // "1.200 a 1.800 millones": la unidad del final vale para la cifra que no tiene.
  const valores = cifras.map((c, i) => c.valor * (c.multiplicador ?? cifras.slice(i + 1).find((s) => s.multiplicador)?.multiplicador ?? 1));
  const [a, b = a] = valores;
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.max(a, b) <= 0) return null;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}
