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
 * Una fila de tabla: en Word va entre barras (`| a | b |`) y en Excel o en un
 * PDF lleva celdas separadas por ` | `. Para empezar una tabla, una línea con
 * una sola separación no cuenta: puede ser prosa.
 */
const esFila = (linea: string) => linea.trimStart().startsWith("|") || linea.split(" | ").length > 2;

/** Fila de Word: abre y cierra con barra. Las demás son de Excel o de un PDF. */
const esFilaWord = (fila: string) => fila.trimStart().startsWith("|") && fila.trimEnd().endsWith("|");

/**
 * Dentro de una tabla de Excel o de PDF también sigue una fila de dos celdas:
 * el extractor quita las celdas vacías del final y `Sede X | 5` cortaba la tabla.
 */
const sigueFila = (linea: string, encabezado: string) =>
  esFila(linea) || (!esFilaWord(encabezado) && linea.split(" | ").length === 2);

/** Sin las filas vacías de un formulario sin diligenciar: solo gastan contexto. */
const conContenido = (fila: string) => /[\p{L}\p{N}]/u.test(fila);

const MARCA_HOJA = /^## Hoja: /;
/** Una nota del extractor, que no es una fila de la hoja. */
const NOTA_EXTRACTOR = /^\[(?:Hoja |Se omitieron |■ = )/;

/**
 * Hasta qué línea llega la hoja de Excel que empieza en `inicio`, si es un
 * listado de dos columnas (código y cantidad). Ahí una fila de dos celdas sí es
 * de una tabla, y una de una sola tiene vacía la segunda. Null en las demás.
 */
function finDeListado(lineas: readonly string[], inicio: number): number | null {
  let fin = inicio + 1;
  let deDos = 0;
  for (; fin < lineas.length && !MARCA_HOJA.test(lineas[fin]); fin++) {
    if (NOTA_EXTRACTOR.test(lineas[fin])) continue;
    const n = lineas[fin].split(" | ").length;
    if (n > 2 || lineas[fin].trimStart().startsWith("|")) return null;
    if (n === 2) deDos++;
  }
  return deDos >= 2 ? fin : null;
}

const MARCA_PAGINA = /^\[Página (\d+)\]\s*$/;
/** La nota que deja el extractor bajo una hoja de más de 5.000 filas. */
const HOJA_RECORTADA = /^\[Hoja recortada/;

/**
 * Si la primera fila es un título sobre el encabezado y no el encabezado: una
 * celda combinada (`|  |  | PROPUESTA DE SERVICIO`) encima de la fila con los
 * nombres. La tabla quedaba sin columnas y no se podía sumar ni cruzar.
 */
function esFilaDeTitulo([primera, segunda]: readonly string[]): boolean {
  if (!primera || !segunda) return false;
  const [arriba, abajo] = [celdas(primera), celdas(segunda)];
  const llenas = abajo.filter(Boolean);
  return arriba.filter(Boolean).length === 1 && arriba.length > 2 && llenas.length > 2 && llenas.every((c) => !/^[\d.,$%\s-]+$/.test(c));
}

/** Una tabla del texto, con la página donde empieza. */
type TablaCruda = { pagina: number | null; titulo: string; filas: string[]; recortada: boolean };

/**
 * Cada tabla del texto con contenido, sin filas vacías ni cortar. Una tabla
 * que sigue en la página siguiente, con las mismas columnas y sin texto en
 * medio, es la misma: si no, su primera fila de datos pasaba por encabezado.
 * Si la página repite el encabezado, se omite.
 */
function* tablasDe(texto: string): Generator<TablaCruda> {
  const lineas = texto.split(/\r?\n/);
  let pagina: number | null = null;
  let previas: string[] = [];
  let finListado = 0;
  for (let i = 0; i < lineas.length; i++) {
    if (MARCA_HOJA.test(lineas[i])) finListado = finDeListado(lineas, i) ?? 0;
    const enListado = (k: number) => k < finListado && Boolean(lineas[k].trim()) && !NOTA_EXTRACTOR.test(lineas[k]);
    const marca = MARCA_PAGINA.exec(lineas[i].trim());
    if (marca) {
      pagina = Number(marca[1]);
      continue;
    }
    if (!esFila(lineas[i]) && !(enListado(i) && lineas[i].includes(" | "))) {
      if (lineas[i].trim()) previas = [...previas, lineas[i].trim()].slice(-LINEAS_TITULO);
      continue;
    }
    const inicio = pagina;
    const filas: string[] = [];
    for (;;) {
      for (; i < lineas.length && (enListado(i) || (filas.length ? sigueFila(lineas[i], filas[0]) : esFila(lineas[i]))); i++) {
        const fila = lineas[i].trimEnd();
        if (!filas.length || fila.trim() !== filas[0].trim()) filas.push(fila);
      }
      // ¿Sigue en la página siguiente? Solo líneas vacías y marcas de página en medio.
      let j = i;
      let paginaSiguiente: number | null = pagina;
      let cruzaPagina = false;
      for (; j < lineas.length; j++) {
        const m = MARCA_PAGINA.exec(lineas[j].trim());
        if (m) {
          paginaSiguiente = Number(m[1]);
          cruzaPagina = true;
        } else if (lineas[j].trim()) break;
      }
      if (cruzaPagina && j < lineas.length && esFila(lineas[j]) && celdas(lineas[j]).length === celdas(filas[0]).length) {
        pagina = paginaSiguiente;
        i = j;
        continue;
      }
      break;
    }
    const siguientes = lineas.slice(i, i + 3).map((l) => l.trim());
    const recortada = siguientes.some((l) => HOJA_RECORTADA.test(l));
    i--;
    const utiles = filas.filter(conContenido);
    while (esFilaDeTitulo(utiles)) previas.push(celdas(utiles.shift()!).filter(Boolean).join(" "));
    const titulo = previas.join("\n").slice(-MAX_TITULO);
    previas = [];
    if (utiles.length) yield { pagina: inicio, titulo, filas: utiles, recortada };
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

export const NOTA_HOJA_RECORTADA = "[Hoja recortada al extraer el texto: faltan filas del archivo original. Un conteo o una suma sobre ella es parcial.]";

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
    const nota = tabla.recortada ? `\n${NOTA_HOJA_RECORTADA}` : "";
    tablas.push({ pagina: tabla.pagina, titulo: tabla.titulo, tabla: recortar([encabezado, ...elegidas]) + nota });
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

/**
 * Las celdas de una fila. En Word se quitan las barras de los bordes. En Excel
 * y PDF se separa por ` | ` sin recortar antes: una fila que empieza con una
 * celda vacía (` | B | C`) conserva esa celda y no corre las columnas.
 */
export function celdas(fila: string): string[] {
  if (esFilaWord(fila)) return fila.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  return fila.trimEnd().split(" | ").map((c) => c.trim());
}

/** Una tabla en celdas: la primera fila son las columnas. */
export type TablaEnCeldas = {
  pagina: number | null;
  titulo: string;
  columnas: string[];
  filas: string[][];
  /** La hoja tenía más filas de las que se extrajeron: un cálculo sobre ella es parcial. */
  recortada?: boolean;
};

/**
 * Las tablas que coinciden con la consulta, completas y en celdas, para
 * contar y sumar en código: sin el tope de caracteres de `tablasCon`.
 */
export function tablasEnCeldas(texto: string, consulta: string): TablaEnCeldas[] {
  const palabras = palabrasClave(consulta);
  return palabras.length ? enCeldas(texto, palabras) : [];
}

/** Todas las tablas del texto, completas y en celdas. */
export const todasEnCeldas = (texto: string): TablaEnCeldas[] => enCeldas(texto, []);

function enCeldas(texto: string, palabras: string[]): TablaEnCeldas[] {
  const tablas: TablaEnCeldas[] = [];
  for (const tabla of tablasDe(texto)) {
    if (palabras.length && !contiene(`${tabla.titulo} ${tabla.filas.join(" ")}`, palabras)) continue;
    const [encabezado, ...cuerpo] = tabla.filas;
    tablas.push({
      pagina: tabla.pagina,
      titulo: tabla.titulo,
      columnas: celdas(encabezado),
      filas: cuerpo.map(celdas),
      ...(tabla.recortada && { recortada: true }),
    });
  }
  return tablas;
}
