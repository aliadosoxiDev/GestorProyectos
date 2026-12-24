import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { decodificarXml, escaparXml } from "./xml";

/**
 * Llena celdas de un Excel existente editando el XML de cada hoja: SheetJS
 * Community no conserva los estilos al guardar, y un formato oficial tiene que
 * llegar a la ART tal cual.
 */

/** Una celda que se quiere escribir. Cadena vacía borra el valor. */
export type EscrituraCelda = { hoja: string; celda: string; valor: string };

/** El valor ya calculado de una celda con fórmula, para quien la abra sin recalcular (vista protegida, visores). */
export type ValorFormula = { hoja: string; celda: string; valor: string | number };

/** El alto mínimo de una fila, en puntos, para que se lea completo un texto largo. */
export type AltoFila = { hoja: string; fila: number; alto: number };

/** Lo más alta que Excel admite una fila. */
const ALTO_MAXIMO = 409;

const columnaDe = (ref: string) => XLSX.utils.decode_cell(ref).c;
const filaDe = (ref: string) => XLSX.utils.decode_cell(ref).r + 1;

/** Contenido XML de una celda con el valor, conservando su estilo. */
function celdaXml(ref: string, estilo: string | null, valor: string) {
  const s = estilo ? ` s="${estilo}"` : "";
  const limpio = valor.trim();
  if (!limpio) return `<c r="${ref}"${s}/>`;
  if (/^-?\d+(\.\d+)?$/.test(limpio) && limpio.length < 16) return `<c r="${ref}"${s}><v>${limpio}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escaparXml(limpio)}</t></is></c>`;
}

/** Cada celda de una fila: dónde empieza, dónde termina y su referencia. */
function celdasDeFila(contenido: string) {
  const celdas: { inicio: number; fin: number; ref: string; estilo: string | null }[] = [];
  const patron = /<c\b([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = patron.exec(contenido))) {
    const atributos = m[1];
    const ref = /\br="([A-Z]+\d+)"/.exec(atributos)?.[1];
    const estilo = /\bs="(\d+)"/.exec(atributos)?.[1] ?? null;
    let fin = m.index + m[0].length;
    if (!m[2]) {
      const cierre = contenido.indexOf("</c>", fin);
      fin = cierre + "</c>".length;
    }
    if (ref) celdas.push({ inicio: m.index, fin, ref, estilo });
    patron.lastIndex = fin;
  }
  return celdas;
}

/** Escribe una celda en el XML de la hoja: la reemplaza si existe, o la crea en su fila en orden. */
export function escribirCeldaXml(xml: string, ref: string, valor: string) {
  const fila = filaDe(ref);
  const columna = columnaDe(ref);
  const patronFila = new RegExp(`<row\\b[^>]*\\br="${fila}"[^>]*?(?:/>|>([\\s\\S]*?)</row>)`);
  const filaXml = patronFila.exec(xml);

  if (!filaXml) {
    const nueva = `<row r="${fila}">${celdaXml(ref, null, valor)}</row>`;
    const filas = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)];
    const siguiente = filas.find((f) => Number(f[1]) > fila);
    if (siguiente?.index !== undefined) return xml.slice(0, siguiente.index) + nueva + xml.slice(siguiente.index);
    if (xml.includes("<sheetData/>")) return xml.replace("<sheetData/>", `<sheetData>${nueva}</sheetData>`);
    return xml.replace("</sheetData>", `${nueva}</sheetData>`);
  }

  const apertura = filaXml[0].startsWith("<row") ? /^<row\b[^>]*?\/?>/.exec(filaXml[0])![0] : "";
  const autocerrada = apertura.endsWith("/>");
  const contenido = autocerrada ? "" : (filaXml[1] ?? "");
  const celdas = celdasDeFila(contenido);
  const existente = celdas.find((c) => c.ref === ref);

  let nuevoContenido: string;
  if (existente) {
    nuevoContenido = contenido.slice(0, existente.inicio) + celdaXml(ref, existente.estilo, valor) + contenido.slice(existente.fin);
  } else {
    const despues = celdas.find((c) => columnaDe(c.ref) > columna);
    const posicion = despues ? despues.inicio : contenido.length;
    nuevoContenido = contenido.slice(0, posicion) + celdaXml(ref, null, valor) + contenido.slice(posicion);
  }
  const aperturaAbierta = autocerrada ? apertura.replace(/\s*\/>$/, ">") : apertura;
  const reemplazo = `${aperturaAbierta}${nuevoContenido}</row>`;
  return xml.slice(0, filaXml.index) + reemplazo + xml.slice(filaXml.index + filaXml[0].length);
}

/** Pide a Excel que recalcule las fórmulas al abrir: las que leen celdas llenadas guardan el valor viejo. */
function recalcularAlAbrir(workbookXml: string) {
  if (/<calcPr\b[^>]*fullCalcOnLoad=/.test(workbookXml)) return workbookXml.replace(/fullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"');
  if (/<calcPr\b/.test(workbookXml)) return workbookXml.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
  return workbookXml.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
}

/** Ruta dentro del zip del XML de cada hoja, por nombre. */
async function rutasDeHojas(zip: JSZip) {
  const libro = await zip.file("xl/workbook.xml")!.async("string");
  const relaciones = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const destinos = new Map<string, string>();
  for (const m of relaciones.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
    const destino = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
    if (id && destino) destinos.set(id, destino.startsWith("/") ? destino.slice(1) : `xl/${destino}`);
  }
  const rutas = new Map<string, string>();
  for (const m of libro.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nombre = /\bname="([^"]*)"/.exec(m[1])?.[1];
    const id = /\br:id="([^"]+)"/.exec(m[1])?.[1];
    const ruta = id && destinos.get(id);
    if (nombre && ruta) rutas.set(decodificarXml(nombre), ruta);
  }
  return rutas;
}

/** Cambia el valor guardado de una celda con fórmula, sin tocar la fórmula. */
export function ponerValorFormula(xml: string, ref: string, valor: string | number) {
  const patron = new RegExp(`<c\\b([^>]*\\br="${ref}"[^>]*)>(<f\\b[^>]*?(?:/>|>[\\s\\S]*?</f>))[\\s\\S]*?</c>`);
  if (!patron.test(xml)) throw new Error(`La celda ${ref} no tiene fórmula`);
  return xml.replace(patron, (_todo, atributos: string, formula: string) => {
    const sinTipo = atributos.replace(/\s*\bt="[^"]*"/, "");
    const tipo = typeof valor === "string" ? ' t="str"' : "";
    return `<c${sinTipo}${tipo}>${formula}<v>${typeof valor === "string" ? escaparXml(valor) : valor}</v></c>`;
  });
}

/** Sube el alto de una fila si es menor que el pedido. Nunca la encoge. */
export function ponerAltoFila(xml: string, fila: number, alto: number) {
  return xml.replace(new RegExp(`<row\\b[^>]*\\br="${fila}"[^>]*>`), (apertura) => {
    const actual = Number(/\bht="([^"]+)"/.exec(apertura)?.[1] ?? 0);
    if (actual >= alto) return apertura;
    const limpia = apertura.replace(/\s+(?:ht|customHeight)="[^"]*"/g, "");
    return limpia.replace(/\s*(\/?)>$/, ` ht="${Math.min(alto, ALTO_MAXIMO)}" customHeight="1"$1>`);
  });
}

/** Aplica las escrituras al archivo original y devuelve el nuevo .xlsx. */
export async function escribirXlsx(bytes: Uint8Array, escrituras: EscrituraCelda[], calculados: ValorFormula[] = [], altos: AltoFila[] = []) {
  const zip = await JSZip.loadAsync(bytes);
  const rutas = await rutasDeHojas(zip);
  const porHoja = new Map<string, EscrituraCelda[]>();
  for (const e of escrituras) porHoja.set(e.hoja, [...(porHoja.get(e.hoja) ?? []), e]);
  for (const [hoja, lista] of porHoja) {
    const ruta = rutas.get(hoja);
    const archivo = ruta && zip.file(ruta);
    if (!archivo) throw new Error(`El formato no tiene la hoja ${hoja}`);
    let xml = await archivo.async("string");
    for (const { celda, valor } of lista) xml = escribirCeldaXml(xml, celda, valor);
    for (const { celda, valor } of calculados.filter((c) => c.hoja === hoja)) xml = ponerValorFormula(xml, celda, valor);
    for (const { fila, alto } of altos.filter((a) => a.hoja === hoja)) xml = ponerAltoFila(xml, fila, alto);
    zip.file(ruta, xml);
  }
  zip.file("xl/workbook.xml", recalcularAlAbrir(await zip.file("xl/workbook.xml")!.async("string")));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
