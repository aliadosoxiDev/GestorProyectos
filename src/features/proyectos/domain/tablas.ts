import { normalizarNombre } from "./organizar-expediente";

/** Una tabla del texto extraído, con el párrafo que la presenta y su página. */
export type TablaEncontrada = {
  pagina: number | null;
  /** Las líneas de texto justo antes de la tabla: la pregunta o el título que la explica. */
  titulo: string;
  tabla: string;
};

/** Cuántas líneas antes de la tabla cuentan como su título. */
const LINEAS_TITULO = 3;
const MAX_TITULO = 400;
/** Una tabla más larga (una hoja de cálculo entera) se corta con un aviso. */
export const MAX_TABLA = 8_000;

const VACIAS = new Set("del las los que por para con una sus segun cada este esta como".split(" "));

/** Las palabras de una consulta que deben aparecer en la tabla o en su título. */
export function palabrasClave(consulta: string): string[] {
  return [...new Set(normalizarNombre(consulta).split(" ").filter((p) => p.length >= 3 && !VACIAS.has(p)))];
}

/**
 * Una fila de tabla: en Word empieza con `|` y en Excel lleva celdas separadas
 * por ` | `. Una línea con una sola barra no es tabla.
 */
const esFila = (linea: string) => linea.trimStart().startsWith("|") || linea.split(" | ").length > 2;

/** Sin las filas vacías de un formulario sin diligenciar: solo gastan contexto. */
const conContenido = (fila: string) => /[\p{L}\p{N}]/u.test(fila);

/** Cada tabla del texto con contenido, sin filas vacías ni cortar. */
function* tablasDe(texto: string): Generator<{ pagina: number | null; titulo: string; filas: string[] }> {
  const lineas = texto.split(/\r?\n/);
  let pagina: number | null = null;
  let previas: string[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const marca = /^\[Página (\d+)\]\s*$/.exec(lineas[i].trim());
    if (marca) {
      pagina = Number(marca[1]);
      continue;
    }
    if (!esFila(lineas[i])) {
      if (lineas[i].trim()) previas = [...previas, lineas[i].trim()].slice(-LINEAS_TITULO);
      continue;
    }
    const filas: string[] = [];
    for (; i < lineas.length && esFila(lineas[i]); i++) filas.push(lineas[i].trim());
    i--;
    const titulo = previas.join("\n").slice(-MAX_TITULO);
    previas = [];
    const utiles = filas.filter(conContenido);
    if (utiles.length) yield { pagina, titulo, filas: utiles };
  }
}

const contiene = (texto: string, palabras: string[]) => {
  const normal = normalizarNombre(texto);
  return palabras.every((p) => normal.includes(p));
};

/** La tabla hasta el tope, cortada por filas y diciendo cuántas faltan. */
function recortar(filas: string[]) {
  const tabla = filas.join("\n");
  if (tabla.length <= MAX_TABLA) return tabla;
  const incluidas: string[] = [];
  let largo = 0;
  for (const fila of filas) {
    if (incluidas.length && largo + fila.length + 1 > MAX_TABLA) break;
    incluidas.push(fila);
    largo += fila.length + 1;
  }
  return `${incluidas.join("\n")}\n[Tabla cortada: faltan ${filas.length - incluidas.length} filas. Pide solo las que necesitas con filas.]`;
}

/**
 * Las tablas del texto que contienen todas las palabras de la consulta, en la
 * tabla o en las líneas que la presentan. Sirve para formularios repetidos
 * (una encuesta por municipio): la pregunta va en el párrafo y las respuestas
 * en la tabla, y una búsqueda por fragmentos solo trae algunas.
 *
 * Con `filas`, de cada tabla quedan el encabezado y las filas que contienen
 * esas palabras: de una hoja de cálculo de cientos de filas, las de un
 * municipio.
 */
export function tablasCon(texto: string, consulta: string, filas?: string): TablaEncontrada[] {
  const palabras = palabrasClave(consulta);
  if (!palabras.length) return [];
  const filtro = filas ? palabrasClave(filas) : [];
  const tablas: TablaEncontrada[] = [];
  for (const tabla of tablasDe(texto)) {
    if (!contiene(`${tabla.titulo} ${tabla.filas.join(" ")}`, palabras)) continue;
    const [encabezado, ...cuerpo] = tabla.filas;
    const elegidas = filtro.length ? cuerpo.filter((f) => contiene(f, filtro)) : cuerpo;
    if (filtro.length && !elegidas.length) continue;
    tablas.push({ pagina: tabla.pagina, titulo: tabla.titulo, tabla: recortar([encabezado, ...elegidas]) });
  }
  return tablas;
}

/** Cuántos encabezados se muestran de un documento cuyas tablas no coincidieron. */
const MAX_ENCABEZADOS = 5;
const MAX_ENCABEZADO = 300;

/**
 * La primera fila de las tablas distintas del texto. Cuando ninguna coincide
 * con la consulta, Hugo ve cómo se llaman las columnas (en una hoja de
 * cálculo suelen ser siglas como VEL_4P) y puede pedirlas con esas palabras
 * en vez de concluir que el documento no tiene tablas.
 */
export function encabezadosDe(texto: string): { tablas: number; encabezados: string[] } {
  let tablas = 0;
  const encabezados = new Set<string>();
  for (const { filas } of tablasDe(texto)) {
    tablas++;
    if (encabezados.size < MAX_ENCABEZADOS) encabezados.add(filas[0].slice(0, MAX_ENCABEZADO));
  }
  return { tablas, encabezados: [...encabezados] };
}

/** Las celdas de una fila, sin las barras de los bordes. */
export function celdas(fila: string): string[] {
  return fila.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/** Una tabla en celdas: la primera fila son las columnas. */
export type TablaEnCeldas = { pagina: number | null; titulo: string; columnas: string[]; filas: string[][] };

/**
 * Las tablas que coinciden con la consulta, completas y en celdas, para
 * contar y sumar en código: sin el tope de caracteres de `tablasCon`.
 */
export function tablasEnCeldas(texto: string, consulta: string): TablaEnCeldas[] {
  const palabras = palabrasClave(consulta);
  if (!palabras.length) return [];
  const tablas: TablaEnCeldas[] = [];
  for (const tabla of tablasDe(texto)) {
    if (!contiene(`${tabla.titulo} ${tabla.filas.join(" ")}`, palabras)) continue;
    const [encabezado, ...cuerpo] = tabla.filas;
    tablas.push({ pagina: tabla.pagina, titulo: tabla.titulo, columnas: celdas(encabezado), filas: cuerpo.map(celdas) });
  }
  return tablas;
}
