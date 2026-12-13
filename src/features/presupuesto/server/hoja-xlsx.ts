import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { decodificarXml, escaparXml } from "@/features/formatos/server/xml";

/**
 * Escribe una hoja de Excel nueva a partir de las filas de una plantilla. El
 * presupuesto y el cronograma tienen tantas filas como ítems o actividades, y
 * la plantilla trae un número fijo: cada fila nueva copia una fila de la
 * plantilla (su alto y el estilo de cada celda) y lleva sus propios valores.
 * Así el archivo conserva los bordes, rellenos y formatos de número de la
 * plantilla, que SheetJS Community no sabe guardar.
 */

/** Lo que va en una celda. Una celda sin valor solo lleva el estilo. */
export type Celda =
  | { texto: string; estilo?: string }
  | { numero: number; estilo?: string }
  /** Fórmula sin `=`, con su valor ya calculado para quien abra el archivo sin recalcular. */
  | { formula: string; valor: number; estilo?: string }
  | { estilo: string };

export type FilaNueva = {
  /** Número de la fila de la plantilla que se copia. Null para una fila sin estilos. */
  molde: number | null;
  /** Celdas por columna (`"C"`). Las que no estén quedan vacías con el estilo del molde. */
  celdas?: Record<string, Celda>;
  /** Conserva los textos y números del molde (no sus fórmulas) en las columnas que no se escriben. */
  conservar?: boolean;
  /** Alto en puntos. Sin él, el del molde. */
  alto?: number;
  /** Hasta qué columna se copian estilos: las que pasen la última del molde toman el estilo de su última celda. */
  hastaColumna?: number;
};

type CeldaMolde = { columna: number; estilo: string | null; xml: string; formula: boolean };
type FilaMolde = { atributos: string; celdas: CeldaMolde[] };

const columna = (indice: number) => XLSX.utils.encode_col(indice);
const indiceColumna = (letras: string) => XLSX.utils.decode_col(letras);

/** Las filas de la hoja de la plantilla, por número. */
export function filasDeHoja(xml: string): Map<number, FilaMolde> {
  const filas = new Map<number, FilaMolde>();
  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const numero = Number(/\br="(\d+)"/.exec(m[1])?.[1]);
    if (!numero) continue;
    const atributos = m[1].replace(/\s*\br="\d+"/, "").replace(/\s*\bspans="[^"]*"/, "");
    const celdas: CeldaMolde[] = [];
    for (const c of (m[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
      if (!ref) continue;
      celdas.push({ columna: indiceColumna(ref), estilo: /\bs="(\d+)"/.exec(c[1])?.[1] ?? null, xml: c[0], formula: /<f\b/.test(c[2] ?? "") });
    }
    filas.set(numero, { atributos, celdas });
  }
  return filas;
}

/** Texto de una celda del molde, si tiene uno sin fórmula. Resuelve las cadenas compartidas. */
export function textoMolde(celda: CeldaMolde | undefined, compartidas: string[]) {
  if (!celda || celda.formula) return null;
  const v = /<v>([\s\S]*?)<\/v>/.exec(celda.xml)?.[1];
  if (v === undefined) return /<t[^>]*>([\s\S]*?)<\/t>/.exec(celda.xml)?.[1] ?? null;
  return /\bt="s"/.test(celda.xml) ? (compartidas[Number(v)] ?? null) : decodificarXml(v);
}

function celdaXml(ref: string, estilo: string | null, celda: Celda | null) {
  const s = estilo ? ` s="${estilo}"` : "";
  if (!celda || !("texto" in celda || "numero" in celda || "formula" in celda)) return `<c r="${ref}"${s}/>`;
  if ("formula" in celda) {
    const valor = Number.isFinite(celda.valor) ? `<v>${celda.valor}</v>` : "";
    return `<c r="${ref}"${s}><f>${escaparXml(celda.formula)}</f>${valor}</c>`;
  }
  if ("numero" in celda) return `<c r="${ref}"${s}><v>${celda.numero}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escaparXml(celda.texto)}</t></is></c>`;
}

function filaXml(numero: number, fila: FilaNueva, molde: FilaMolde) {
  const porColumna = new Map(molde.celdas.map((c) => [c.columna, c]));
  const escritas = new Map(Object.entries(fila.celdas ?? {}).map(([letras, celda]) => [indiceColumna(letras), celda]));
  const ultimaMolde = Math.max(-1, ...molde.celdas.map((c) => c.columna));
  const hasta = Math.max(ultimaMolde, fila.hastaColumna ?? -1, ...escritas.keys());
  const estiloExtra = molde.celdas.at(-1)?.estilo ?? null;

  const celdas: string[] = [];
  for (let c = 0; c <= hasta; c++) {
    const base = porColumna.get(c);
    const escrita = escritas.get(c);
    if (!base && !escrita && c <= ultimaMolde) continue;
    const ref = `${columna(c)}${numero}`;
    const estilo = (escrita && "estilo" in escrita && escrita.estilo) || base?.estilo || (c > ultimaMolde ? estiloExtra : null);
    if (escrita) celdas.push(celdaXml(ref, estilo, escrita));
    else if (fila.conservar && base && !base.formula) celdas.push(base.xml.replace(/\br="[A-Z]+\d+"/, `r="${ref}"`));
    else celdas.push(celdaXml(ref, estilo, null));
  }
  let atributos = molde.atributos;
  if (fila.alto !== undefined) {
    atributos = atributos.replace(/\s*\bht="[^"]*"/, "").replace(/\s*\bcustomHeight="[^"]*"/, "");
    atributos += ` ht="${fila.alto}" customHeight="1"`;
  }
  return `<row r="${numero}"${atributos}>${celdas.join("")}</row>`;
}

/**
 * La hoja de la plantilla con las filas nuevas en lugar de las suyas, y sus
 * celdas combinadas. Las columnas, la vista y la configuración de impresión
 * quedan como en la plantilla.
 */
export function rehacerHoja(xml: string, filas: FilaNueva[], combinadas: string[]) {
  const moldes = filasDeHoja(xml);
  const cuerpo = filas
    .map((fila, i) => {
      const molde = fila.molde === null ? { atributos: "", celdas: [] } : moldes.get(fila.molde);
      if (!molde) throw new Error(`La plantilla no tiene la fila ${fila.molde}`);
      return filaXml(i + 1, fila, molde);
    })
    .join("");

  const ultimaColumna = Math.max(0, ...[...cuerpo.matchAll(/<c r="([A-Z]+)\d+"/g)].map((m) => indiceColumna(m[1])));
  const dimension = `A1:${columna(ultimaColumna)}${Math.max(filas.length, 1)}`;
  const celdasCombinadas = combinadas.length
    ? `<mergeCells count="${combinadas.length}">${combinadas.map((r) => `<mergeCell ref="${r}"/>`).join("")}</mergeCells>`
    : "";

  return xml
    .replace(/<dimension\b[^>]*\/>/, `<dimension ref="${dimension}"/>`)
    .replace(/<sheetData\s*\/>|<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${cuerpo}</sheetData>`)
    .replace(/<mergeCells\b[\s\S]*?<\/mergeCells>/, "")
    .replace("</sheetData>", `</sheetData>${celdasCombinadas}`)
    .replace(/<selection\b[^>]*\/>/g, '<selection activeCell="A1" sqref="A1"/>')
    .replace(/\s*\btopLeftCell="[^"]*"/g, "");
}

/** Agrega un relleno sólido con bordes de otro estilo y devuelve el número del estilo nuevo. */
export function agregarRelleno(estilos: string, base: string, rgb: string): { estilos: string; estilo: string } {
  const fills = /<fills count="(\d+)">([\s\S]*?)<\/fills>/.exec(estilos);
  const xfs = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(estilos);
  if (!fills || !xfs) throw new Error("La plantilla no tiene rellenos ni estilos de celda");
  const relleno = Number(fills[1]);
  const estilo = Number(xfs[1]);
  const lista = [...xfs[2].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0]);
  const original = lista[Number(base)];
  if (!original) throw new Error(`La plantilla no tiene el estilo ${base}`);
  const nuevo = original
    .replace(/\bfillId="\d+"/, `fillId="${relleno}"`)
    .replace(/<xf\b(?![^>]*applyFill)/, '<xf applyFill="1"');
  const resultado = estilos
    .replace(
      fills[0],
      `<fills count="${relleno + 1}">${fills[2]}<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill></fills>`,
    )
    .replace(xfs[0], `<cellXfs count="${estilo + 1}">${xfs[2]}${nuevo}</cellXfs>`);
  return { estilos: resultado, estilo: String(estilo) };
}

/** El libro de la plantilla abierto, con la ruta de cada hoja por nombre y sus cadenas compartidas. */
export async function abrirLibro(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const leer = async (ruta: string) => {
    const archivo = zip.file(ruta);
    if (!archivo) throw new Error(`La plantilla no tiene ${ruta}`);
    return archivo.async("string");
  };
  const libro = await leer("xl/workbook.xml");
  const relaciones = await leer("xl/_rels/workbook.xml.rels");
  const destinos = new Map<string, string>();
  for (const m of relaciones.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
    const destino = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
    if (id && destino) destinos.set(id, destino.startsWith("/") ? destino.slice(1) : `xl/${destino}`);
  }
  const hojas = new Map<string, string>();
  for (const m of libro.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nombre = /\bname="([^"]*)"/.exec(m[1])?.[1];
    const ruta = destinos.get(/\br:id="([^"]+)"/.exec(m[1])?.[1] ?? "");
    if (nombre && ruta) hojas.set(decodificarXml(nombre).trim(), ruta);
  }
  const compartidas = zip.file("xl/sharedStrings.xml")
    ? [...(await leer("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        decodificarXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
      )
    : [];
  const rutaDe = (hoja: string) => {
    const ruta = hojas.get(hoja);
    if (!ruta) throw new Error(`La plantilla no tiene la hoja ${hoja}`);
    return ruta;
  };
  return {
    zip,
    compartidas,
    leer,
    hoja: (nombre: string) => leer(rutaDe(nombre)),
    escribirHoja: (nombre: string, xml: string) => void zip.file(rutaDe(nombre), xml),
  };
}

/**
 * Cierra el libro: quita la cadena de cálculo de la plantilla (apunta a celdas
 * que ya no existen y Excel lo reportaría dañado), pide recalcular al abrir y
 * deja activa la primera hoja.
 */
export async function cerrarLibro(zip: JSZip) {
  zip.remove("xl/calcChain.xml");
  const tipos = await zip.file("[Content_Types].xml")!.async("string");
  zip.file("[Content_Types].xml", tipos.replace(/<Override\b[^>]*calcChain[^>]*\/>/g, ""));
  const relaciones = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  zip.file("xl/_rels/workbook.xml.rels", relaciones.replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g, ""));

  let libro = await zip.file("xl/workbook.xml")!.async("string");
  libro = /<calcPr\b/.test(libro)
    ? libro.replace(/<calcPr\b([^>]*?)\/>/, (_, a: string) => `<calcPr${a.replace(/\s*\bfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`)
    : libro.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
  libro = libro.replace(/\bactiveTab="\d+"/, 'activeTab="0"').replace(/\bfirstSheet="\d+"/, 'firstSheet="0"');
  zip.file("xl/workbook.xml", libro);

  for (const ruta of Object.keys(zip.files).filter((r) => /^xl\/worksheets\/sheet\d+\.xml$/.test(r))) {
    const xml = await zip.file(ruta)!.async("string");
    const primera = ruta === "xl/worksheets/sheet1.xml";
    zip.file(
      ruta,
      xml.replace(/<sheetView\b([^>]*?)>/, (_, a: string) => `<sheetView${a.replace(/\s*\btabSelected="[^"]*"/, "")}${primera ? ' tabSelected="1"' : ""}>`),
    );
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Columna en letras de un índice desde 0. */
export { columna as letraColumna };

/** Alto de una fila para que un texto largo se vea entero en una columna de `ancho` caracteres. */
export function altoPara(textos: string[], ancho: number, base = 14.4) {
  const lineas = Math.max(1, ...textos.map((t) => Math.ceil((t.length * 1.1) / ancho)));
  return Math.round(lineas * base * 10) / 10;
}
