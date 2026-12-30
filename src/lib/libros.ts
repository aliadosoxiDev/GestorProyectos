/** Leer tablas de un libro de Excel: dónde está el encabezado, qué filas son datos y cómo se compara cada valor. */

/** Un valor de celda tal como lo entrega la hoja. */
export type Valor = string | number | boolean | Date | null | undefined;

/** Encabezado comparable: sin tildes, mayúsculas, espacios dobles ni saltos de línea. */
export function claveEncabezado(texto: Valor): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El valor como sale en el anexo. Un entero largo (un código DANE de 12
 * cifras) se pasa a texto: como número, Excel lo muestra en notación
 * científica y pierde las últimas cifras al editarlo.
 */
export function valorAnexo(v: Valor): string | number | Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) >= 1e10 ? String(v) : v;
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (v instanceof Date) return v;
  const t = v.trim();
  return t === "" ? null : t;
}

/** Valor para unir filas de dos hojas: el mismo código escrito como número o como texto coincide. */
export function valorClave(v: Valor): string {
  if (typeof v === "number") return String(v);
  return claveEncabezado(v).replace(/\.0+$/, "");
}

export type Hoja = {
  nombre: string;
  filas: Valor[][];
  /** Filas vacías que Excel tiene antes de la primera de `filas`, que empieza donde empiezan los datos. */
  filasAntes?: number;
};

/** Hasta qué fila se busca el encabezado de una tabla. */
const MAX_FILA_ENCABEZADO = 40;

/**
 * La hoja y la fila donde está el encabezado con todas las columnas pedidas.
 * Si se nombra la hoja se busca solo ahí. Devuelve las posiciones de cada
 * columna o lo que no se encontró.
 */
export function ubicarTabla(hojas: readonly Hoja[], hoja: string | null, encabezados: readonly string[]) {
  const buscadas = encabezados.map(claveEncabezado);
  const candidatas = hoja ? hojas.filter((h) => claveEncabezado(h.nombre) === claveEncabezado(hoja)) : hojas;
  if (hoja && candidatas.length === 0) return { error: `El libro no tiene la hoja "${hoja}". Hojas: ${hojas.map((h) => h.nombre).join(", ")}.` };

  let mejor: { hoja: string; faltan: string[] } | null = null;
  for (const h of candidatas) {
    for (let i = 0; i < Math.min(h.filas.length, MAX_FILA_ENCABEZADO); i++) {
      const fila = h.filas[i].map(claveEncabezado);
      const posiciones = buscadas.map((b) => fila.indexOf(b));
      const faltan = encabezados.filter((_, k) => posiciones[k] < 0);
      if (faltan.length === 0) return { hoja: h, fila: i, posiciones };
      if (!mejor || faltan.length < mejor.faltan.length) mejor = { hoja: h.nombre, faltan };
    }
  }
  return { error: mejor ? `En la hoja "${mejor.hoja}" no están las columnas ${mejor.faltan.join(", ")}.` : "El libro no tiene filas." };
}

/** Las filas de datos bajo el encabezado, sin las vacías ni las de total. */
export function filasDeDatos(h: Hoja, fila: number, posiciones: readonly number[]) {
  return h.filas
    .slice(fila + 1)
    .filter((f) => {
      const valores = posiciones.map((p) => valorAnexo(f[p]));
      if (valores.every((v) => v === null)) return false;
      return !/^(sub)?total\b/i.test(String(valores.find((v) => v !== null) ?? ""));
    });
}

/** Hasta cuántas columnas se muestran del encabezado de una hoja. */
const MAX_ENCABEZADOS = 40;

/**
 * La posición de la fila que parece el encabezado: la primera con al menos tres
 * celdas de texto, o con dos si ninguna fila de la hoja llena más de dos (un
 * listado de código y cantidad). -1 si no hay.
 */
function posicionEncabezado(h: Hoja) {
  const minimo = h.filas.every((f) => f.filter((c) => valorAnexo(c) !== null).length <= 2) ? 2 : 3;
  return h.filas.slice(0, MAX_FILA_ENCABEZADO).findIndex((f) => f.filter((c) => typeof c === "string" && c.trim()).length >= minimo);
}

/**
 * Las hojas del libro con la fila que parece su encabezado, en qué fila de
 * Excel está y cuántas filas tiene debajo. Es lo que Hugo ve para elegir las
 * columnas del anexo con su nombre exacto.
 */
export function encabezadosDelLibro(hojas: readonly Hoja[]) {
  return hojas.map((h) => {
    const i = posicionEncabezado(h);
    if (i < 0) return { hoja: h.nombre, encabezados: [], filas: h.filas.length };
    const encabezados = h.filas[i].map((c) => String(c ?? "").trim()).filter(Boolean).slice(0, MAX_ENCABEZADOS);
    return { hoja: h.nombre, filaEncabezado: (h.filasAntes ?? 0) + i + 1, encabezados, filas: h.filas.slice(i + 1).filter((f) => f.some((c) => valorAnexo(c) !== null)).length };
  });
}

/**
 * Cómo se lee cada hoja con pandas: los argumentos y las columnas tal cual, sin
 * limpiarlas. Muchos libros empiezan en la fila 2 y, sin `header`, pandas toma
 * la fila vacía como encabezado y ninguna columna aparece con su nombre.
 */
export function hojasParaPandas(hojas: readonly Hoja[]) {
  return hojas.map((h) => {
    const i = posicionEncabezado(h);
    const nombre = `sheet_name=${JSON.stringify(h.nombre)}`;
    if (i < 0) return { leer: `${nombre}, header=None`, columnas: [] };
    const columnas = h.filas[i].filter((c) => c !== null && c !== undefined && c !== "").map(String).slice(0, MAX_ENCABEZADOS);
    return { leer: `${nombre}, header=${(h.filasAntes ?? 0) + i}`, columnas };
  });
}

/**
 * Una tabla de un libro del expediente como fuente de `armarTabla`: la hoja y
 * la fila de encabezado donde están las columnas pedidas, con todas sus
 * columnas y las filas de datos debajo.
 */
export function fuenteDeLibro(hojas: readonly Hoja[], hoja: string | null, encabezados: readonly string[]): { columnas: string[]; filas: Valor[][] } | { error: string } {
  const ubicada = ubicarTabla(hojas, hoja, encabezados);
  if (!ubicada.hoja) return { error: ubicada.error ?? "No se encontró la tabla." };
  const columnas = ubicada.hoja.filas[ubicada.fila].map((c) => String(c ?? "").trim());
  // Se miran todas las columnas para descartar las filas vacías y las de total.
  const todas = columnas.map((_, i) => i);
  const filas = filasDeDatos(ubicada.hoja, ubicada.fila, todas).map((f) => todas.map((i) => valorAnexo(f[i])));
  return { columnas, filas };
}

/** El mismo código escrito como número, con guiones o sin los ceros de adelante, que Excel quita. */
export const codigoComparable = (v: Valor) => claveEncabezado(v).replace(/\.0+$/, "").replace(/[\s.\-_/]/g, "").replace(/^0+/, "");
