import { esHojaDeCalculo } from "@/lib/hojas-calculo";

/**
 * Hasta este tamaño un libro de hoja de cálculo llega entero a la evaluación.
 * Uno más grande es casi siempre una cotización del Acuerdo Marco de Precios
 * o un modelo de precios: unas pestañas pequeñas con lo que el proyecto pide y
 * otras con el catálogo completo (en Risaralda, 41.000 caracteres de cotización
 * y 10,8 millones de catálogo en el mismo archivo).
 */
export const MAX_LIBRO_COMPLETO = 300_000;

const MARCA_HOJA = /^## Hoja: /m;
const MAX_ENCABEZADO = 600;
/** Pestañas que dicen qué pide el proyecto y cuánto cuesta: van primero. */
const PESTANA_CENTRAL = /cotiza|resumen|totales|presupuesto/i;

type Pestana = { nombre: string; texto: string };

function pestanas(texto: string): { preambulo: string; lista: Pestana[] } {
  const inicio = texto.search(MARCA_HOJA);
  if (inicio < 0) return { preambulo: texto, lista: [] };
  const lista = texto.slice(inicio).split(/^(?=## Hoja: )/m).map((parte) => ({
    nombre: parte.slice("## Hoja: ".length, parte.indexOf("\n") < 0 ? undefined : parte.indexOf("\n")).trim(),
    texto: parte.trimEnd(),
  }));
  return { preambulo: texto.slice(0, inicio), lista };
}

/** Una pestaña grande en dos líneas: su tamaño, sus filas y su encabezado. */
function resumen({ nombre, texto }: Pestana) {
  const lineas = texto.split("\n").slice(1).filter((l) => l.trim() && !l.startsWith("["));
  const encabezado = lineas.find((l) => l.split(" | ").filter((c) => c.trim()).length >= 3) ?? lineas[0] ?? "";
  const recorte = /\[Hoja recortada: se leyeron las primeras ([\d.]+) de ([\d.]+) filas/.exec(texto);
  const filas = recorte ? `${recorte[2]} filas` : `${lineas.length.toLocaleString("es-CO")} filas`;
  const corto = encabezado.length > MAX_ENCABEZADO ? `${encabezado.slice(0, MAX_ENCABEZADO)}…` : encabezado;
  return `## Hoja: ${nombre}\n[Pestaña resumida para la evaluación: ${texto.length.toLocaleString("es-CO")} caracteres y ${filas}. Encabezado: ${corto}]`;
}

/**
 * Si el libro no cabe en MAX_LIBRO_COMPLETO, resume sus pestañas más grandes
 * (de la mayor a la menor) hasta que cabe. De las que quedan enteras van
 * primero la cotización, el resumen y los totales, y luego las demás de la
 * menor a la mayor: así llegan al inicio del texto, que es lo que siempre ve
 * el dictamen. Es una función pura del texto guardado: la
 * lectura por lotes y el dictamen la aplican igual y sus posiciones coinciden.
 */
export function compactarLibro(texto: string, maximo = MAX_LIBRO_COMPLETO): { texto: string; resumidas: number } {
  if (texto.length <= maximo) return { texto, resumidas: 0 };
  const { preambulo, lista } = pestanas(texto);
  if (lista.length === 0) return { texto, resumidas: 0 };
  const resumidas = new Set<Pestana>();
  let total = preambulo.length + lista.reduce((n, p) => n + p.texto.length + 2, 0);
  for (const p of [...lista].sort((a, b) => b.texto.length - a.texto.length)) {
    if (total <= maximo) break;
    total -= p.texto.length - resumen(p).length;
    resumidas.add(p);
  }
  if (resumidas.size === 0) return { texto, resumidas: 0 };
  const central = (p: Pestana) => (PESTANA_CENTRAL.test(p.nombre) ? 0 : 1);
  const enteras = lista.filter((p) => !resumidas.has(p))
    .sort((a, b) => central(a) - central(b) || a.texto.length - b.texto.length);
  const aviso =
    `[Libro de ${lista.length} pestañas. ${resumidas.size === 1 ? "La más grande va resumida" : `Las ${resumidas.size} más grandes van resumidas`} al final ` +
    "con su encabezado y número de filas: suelen ser catálogos y listas de opciones. Su contenido no llega a esta evaluación, " +
    "así que no concluyas que falta un dato que podría estar en ellas.]";
  const partes = [preambulo.trim(), aviso, ...enteras.map((p) => p.texto), ...lista.filter((p) => resumidas.has(p)).map(resumen)];
  return { texto: partes.filter(Boolean).join("\n\n"), resumidas: resumidas.size };
}

/** El texto de un soporte como lo ve la evaluación: los libros grandes, compactados. */
export function textoParaEvaluar(documento: { nombre: string; mimeType?: string | null }, texto: string) {
  return esHojaDeCalculo(documento.mimeType, documento.nombre) ? compactarLibro(texto) : { texto, resumidas: 0 };
}

type Entrada = { nombre: string; mimeType: string; extraido: { texto: string | null } };

/**
 * Las entradas del expediente con los libros grandes compactados. `compactadas`
 * marca cuáles perdieron pestañas, para que la cobertura no las dé por completas.
 */
export function compactarEntradas<T extends Entrada>(entradas: T[]): { entradas: T[]; compactadas: boolean[] } {
  const compactadas = entradas.map(() => false);
  const resultado = entradas.map((d, i) => {
    if (!d.extraido.texto) return d;
    const { texto, resumidas } = textoParaEvaluar(d, d.extraido.texto);
    if (!resumidas) return d;
    compactadas[i] = true;
    return { ...d, extraido: { ...d.extraido, texto } };
  });
  return { entradas: resultado, compactadas };
}
