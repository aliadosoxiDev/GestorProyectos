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

/**
 * Las tablas del texto que contienen todas las palabras de la consulta, en la
 * tabla o en las líneas que la presentan. Sirve para formularios repetidos
 * (una encuesta por municipio): la pregunta va en el párrafo y las respuestas
 * en la tabla, y una búsqueda por fragmentos solo trae algunas.
 */
export function tablasCon(texto: string, consulta: string): TablaEncontrada[] {
  const palabras = palabrasClave(consulta);
  if (!palabras.length) return [];
  const lineas = texto.split(/\r?\n/);
  const tablas: TablaEncontrada[] = [];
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
    if (!utiles.length) continue;
    const contenido = normalizarNombre(`${titulo} ${utiles.join(" ")}`);
    if (!palabras.every((p) => contenido.includes(p))) continue;
    const tabla = utiles.join("\n");
    tablas.push({
      pagina,
      titulo,
      tabla: tabla.length <= MAX_TABLA ? tabla : `${tabla.slice(0, tabla.lastIndexOf("\n", MAX_TABLA))}\n[Tabla cortada: sigue en el documento.]`,
    });
  }
  return tablas;
}
