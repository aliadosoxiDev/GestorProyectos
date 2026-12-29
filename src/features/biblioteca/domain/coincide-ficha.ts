/** Palabras que no distinguen un documento de otro: se ignoran si hay otras. */
const VACIAS = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "o", "para", "por", "y"]);

export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

const palabras = (texto: string) => normalizar(texto).match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Si la ficha tiene todas las palabras buscadas, en cualquier orden. Cada una
 * cuenta desde el inicio de una palabra: «factibilidad» no trae los de
 * prefactibilidad. Lo que no esté en la ficha lo encuentra la búsqueda en el texto.
 */
export function coincideFicha(campos: readonly string[], busqueda: string) {
  if (!busqueda.trim()) return true;
  const todas = palabras(busqueda);
  const utiles = todas.filter((p) => !VACIAS.has(p));
  const buscadas = utiles.length > 0 ? utiles : todas;
  if (buscadas.length === 0) return false;
  const ficha = campos.flatMap(palabras);
  return buscadas.every((buscada) => ficha.some((palabra) => palabra.startsWith(buscada)));
}
