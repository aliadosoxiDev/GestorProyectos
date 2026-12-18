import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { HojaFormato } from "../domain/catalogo";
import { decodificarXml, escaparXml } from "@/lib/documentos/xml";

/**
 * Lectura y llenado de los formatos en Excel de la ART. Se lee con SheetJS,
 * pero se escribe editando el XML de cada hoja: SheetJS Community no conserva
 * los estilos al guardar, y el formato tiene que llegar a la ART tal cual.
 */


/** Una celda que el llenador quiere escribir. Cadena vacía borra el valor. */
export type EscrituraCelda = { hoja: string; celda: string; valor: string };

/** Por qué no se escribió una celda. */
export type CeldaRechazada = EscrituraCelda & { motivo: string };

/** Textos de las plantillas que marcan un dato por llenar y se pueden reemplazar. */
const MARCADOR = /^\s*(<[^>]*>|\.{3,}|…+|x{3,}|_{3,}|\s*Indique [^]*)\s*$/i;

/** Rango en notación A1 (`B3:C23`) o una sola celda. */
type Rango = { s: { r: number; c: number }; e: { r: number; c: number } };

const dentro = (rango: Rango, r: number, c: number) => r >= rango.s.r && r <= rango.e.r && c >= rango.s.c && c <= rango.e.c;

function hojaDe(libro: XLSX.WorkBook, nombre: string) {
  const real = libro.SheetNames.find((n) => n.trim() === nombre.trim());
  return real ? { real, hoja: libro.Sheets[real] } : null;
}

/**
 * Las hojas del formato que no están en el archivo. La ART publica versiones
 * nuevas de sus formatos: si una cambia el nombre de una hoja, el llenado no
 * debe saltársela en silencio.
 */
export function hojasFaltantes(bytes: Uint8Array, hojas: HojaFormato[]): string[] {
  // Solo los nombres: sin leer las celdas de cada hoja.
  const { SheetNames } = XLSX.read(bytes, { bookSheets: true });
  const presentes = new Set(SheetNames.map((n) => n.trim()));
  return hojas.map(({ nombre }) => nombre.trim()).filter((nombre) => !presentes.has(nombre));
}

/** Texto de una celda tal como lo vería una persona. */
function textoCelda(celda: XLSX.CellObject | undefined) {
  if (!celda || celda.v == null) return "";
  return String(celda.w ?? celda.v).trim();
}

/**
 * El formato como texto para el modelo: cada hoja con sus celdas no vacías
 * por fila, las combinadas y las celdas con fórmula (que no se tocan).
 */
export function textoCuadricula(bytes: Uint8Array, hojas: HojaFormato[]) {
  const libro = XLSX.read(bytes, { cellFormula: true });
  const bloques: string[] = [];
  for (const { nombre, hastaFila } of hojas) {
    const encontrada = hojaDe(libro, nombre);
    if (!encontrada) continue;
    const { hoja } = encontrada;
    const rango = XLSX.utils.decode_range(hoja["!ref"] ?? "A1:A1");
    const ultima = Math.min(rango.e.r, (hastaFila ?? Infinity) - 1);
    const lineas = [`## Hoja "${nombre.trim()}"`];
    const combinadas = (hoja["!merges"] ?? []).filter((m) => m.s.r <= ultima).map((m) => XLSX.utils.encode_range(m));
    if (combinadas.length > 0) lineas.push(`Celdas combinadas (se escribe en la primera): ${combinadas.join(" ")}`);
    for (let r = rango.s.r; r <= ultima; r++) {
      const celdas: string[] = [];
      for (let c = rango.s.c; c <= rango.e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const celda = hoja[ref] as XLSX.CellObject | undefined;
        if (celda?.f) celdas.push(`${ref}=[fórmula]`);
        else {
          const texto = textoCelda(celda);
          if (texto) celdas.push(`${ref}=${JSON.stringify(texto.length > 300 ? `${texto.slice(0, 300)}…` : texto)}`);
        }
      }
      if (celdas.length > 0) lineas.push(`Fila ${r + 1}: ${celdas.join(" | ")}`);
    }
    bloques.push(lineas.join("\n"));
  }
  return bloques.join("\n\n");
}

/**
 * Decide qué escrituras se aplican: solo en las hojas del formato, nunca sobre
 * una fórmula ni sobre un rótulo de la plantilla. Una celda dentro de una
 * combinada se lleva a la primera. Se puede sobrescribir una celda con
 * marcador (`<...>`, `……`, `XXX`) o dentro de los rangos `reemplazables`
 * (datos de ejemplo que trae la plantilla).
 */
export function filtrarEscrituras(
  bytes: Uint8Array,
  hojas: HojaFormato[],
  escrituras: EscrituraCelda[],
  reemplazables: Record<string, string[]> = {},
) {
  const libro = XLSX.read(bytes, { cellFormula: true });
  const aceptadas = new Map<string, EscrituraCelda>();
  const rechazadas: CeldaRechazada[] = [];

  for (const escritura of escrituras) {
    const config = hojas.find((h) => h.nombre.trim() === escritura.hoja.trim());
    const encontrada = config && hojaDe(libro, config.nombre);
    if (!config || !encontrada) {
      rechazadas.push({ ...escritura, motivo: "La hoja no es del formato" });
      continue;
    }
    const { hoja } = encontrada;
    let pos: { r: number; c: number };
    try {
      pos = XLSX.utils.decode_cell(escritura.celda.trim().toUpperCase());
      if (pos.r < 0 || pos.c < 0 || Number.isNaN(pos.r) || Number.isNaN(pos.c)) throw new Error();
    } catch {
      rechazadas.push({ ...escritura, motivo: "Celda inválida" });
      continue;
    }
    if (config.hastaFila && pos.r + 1 > config.hastaFila) {
      rechazadas.push({ ...escritura, motivo: "Fuera de las filas del formato" });
      continue;
    }
    const combinada = (hoja["!merges"] ?? []).find((m) => dentro(m, pos.r, pos.c));
    if (combinada) pos = combinada.s;
    const ref = XLSX.utils.encode_cell(pos);
    const actual = hoja[ref] as XLSX.CellObject | undefined;
    if (actual?.f) {
      rechazadas.push({ ...escritura, celda: ref, motivo: "Tiene una fórmula" });
      continue;
    }
    const texto = textoCelda(actual);
    const reemplazable = (reemplazables[config.nombre.trim()] ?? []).some((r) => dentro(XLSX.utils.decode_range(r), pos.r, pos.c));
    if (texto && !reemplazable && !MARCADOR.test(texto)) {
      rechazadas.push({ ...escritura, celda: ref, motivo: "Es un rótulo de la plantilla" });
      continue;
    }
    aceptadas.set(`${encontrada.real}!${ref}`, { hoja: encontrada.real, celda: ref, valor: escritura.valor });
  }
  return { aceptadas: [...aceptadas.values()], rechazadas };
}

/* -------------------------------------------------------------------------- */
/*                          Escritura sobre el XML                             */
/* -------------------------------------------------------------------------- */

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

/** Aplica las escrituras ya filtradas al archivo original y devuelve el nuevo .xlsx. */
export async function escribirXlsx(bytes: Uint8Array, escrituras: EscrituraCelda[]) {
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
    zip.file(ruta, xml);
  }
  zip.file("xl/workbook.xml", recalcularAlAbrir(await zip.file("xl/workbook.xml")!.async("string")));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
