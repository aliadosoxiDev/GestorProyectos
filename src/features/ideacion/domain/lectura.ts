/** Una versión sin huella sigue siendo independiente aunque tenga el mismo nombre. */
export function sinCopias<T extends { nombre: string; sha256: string | null }>(documentos: T[]) {
  const originales = new Map<string, string>();
  const copias: { nombre: string; original: string }[] = [];
  const unicos = documentos.filter(({ nombre, sha256 }) => {
    if (!sha256) return true;
    const original = originales.get(sha256);
    if (original !== undefined) {
      copias.push({ nombre, original });
      return false;
    }
    originales.set(sha256, nombre);
    return true;
  });
  return { unicos, copias };
}

const palabras = (texto: string) => new Set(texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[a-z0-9]{4,}/g));
const aviso = "[Selección parcial de filas. Un catálogo no acredita una cotización del proyecto.]\n";
const central = /cotiza|resumen|totales|presupuesto|oferta/i;
const total = /\b(total|subtotal|valor total|costo total)\b/i;

/**
 * Las posiciones son líneas del texto extraído, no números de fila del libro.
 * Conserva el título y el encabezado junto a las filas que caben de cada hoja.
 */
export function seleccionarFilas(texto: string, consulta: string, limite: number) {
  const terminos = palabras(consulta);
  for (const comun of ["para", "como", "esta", "desde", "entre", "mediante", "sobre"]) terminos.delete(comun);
  const lineas = texto.split("\n");
  let hoja = -1;
  let encabezado = -1;
  let prioridad = 0;
  const filas = [];
  for (const [i, linea] of lineas.entries()) {
    if (linea.startsWith("## Hoja: ")) {
      hoja = i;
      encabezado = -1;
      prioridad = central.test(linea) ? 8 : 0;
      continue;
    }
    if (!linea.trim() || linea.startsWith("[")) continue;
    if (encabezado < 0 && linea.includes(" | ")) encabezado = i;
    let puntos = prioridad;
    if (total.test(linea) && /\d/.test(linea)) puntos += 6;
    for (const palabra of palabras(linea)) if (terminos.has(palabra)) puntos += 3;
    filas.push({ i, hoja, encabezado, puntos });
  }
  const seleccion = new Set<number>();
  let disponible = limite - aviso.length;
  for (const fila of filas.sort((a, b) => b.puntos - a.puntos || a.i - b.i)) {
    const nuevas = [...new Set([fila.hoja, fila.encabezado, fila.i])].filter((n) => n >= 0 && !seleccion.has(n));
    const costo = nuevas.reduce((s, n) => s + lineas[n].length + 1, 0);
    if (costo > disponible) continue;
    for (const n of nuevas) seleccion.add(n);
    disponible -= costo;
    if (disponible < 2) break;
  }
  return [...seleccion].sort((a, b) => a - b);
}

export function reunirFilas(texto: string, indices: number[], limite: number) {
  const lineas = texto.split("\n");
  const muestra = indices.length ? indices.map((i) => lineas[i]).join("\n") : texto.slice(0, limite - aviso.length);
  return aviso + muestra;
}
