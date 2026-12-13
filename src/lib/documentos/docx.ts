import "server-only";
import JSZip from "jszip";
import { decodificarXml, escaparXml } from "./xml";

/**
 * Lectura y llenado de los formatos en Word de la ART (cartas, certificados,
 * diagnósticos). El llenador reescribe párrafos enteros y aquí se reparte el
 * texto nuevo entre los fragmentos (`<w:t>`) del original, palabra por
 * palabra: lo que no cambia conserva su formato y lo nuevo toma el del
 * fragmento que reemplaza (el marcador `……`, casi siempre).
 */

const DOCUMENTO = "word/document.xml";

/** Un fragmento de texto del párrafo: posición del contenido de `<w:t>` dentro del XML del párrafo. */
type Fragmento = { inicio: number; fin: number; texto: string };

type Parrafo = { inicio: number; fin: number; xml: string; fragmentos: Fragmento[]; enTabla: boolean; imagen: boolean };

/** Un párrafo como lo ve el llenador. */
export type ParrafoFormato = { indice: number; texto: string; enTabla: boolean; imagen: boolean };

/** El texto nuevo de un párrafo. */
export type CambioParrafo = { parrafo: number; texto: string };

/** Párrafos sin otros párrafos dentro (los de un cuadro de texto se cuentan aparte), en orden. */
function parrafos(xml: string): Parrafo[] {
  const lista: Parrafo[] = [];
  const pila: { inicio: number; conHijos: boolean }[] = [];
  const patron = /<w:p\b[^>]*?\/>|<w:p\b[^>]*>|<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = patron.exec(xml))) {
    const etiqueta = m[0];
    if (etiqueta.endsWith("/>")) {
      if (pila.length > 0) pila[pila.length - 1].conHijos = true;
      lista.push(armar(xml, m.index, m.index + etiqueta.length));
    } else if (etiqueta.startsWith("</")) {
      const abierto = pila.pop();
      if (!abierto) continue;
      if (pila.length > 0) pila[pila.length - 1].conHijos = true;
      if (!abierto.conHijos) lista.push(armar(xml, abierto.inicio, m.index + etiqueta.length));
    } else {
      pila.push({ inicio: m.index, conHijos: false });
    }
  }
  return lista.sort((a, b) => a.inicio - b.inicio);
}

function armar(documento: string, inicio: number, fin: number): Parrafo {
  const xml = documento.slice(inicio, fin);
  const fragmentos: Fragmento[] = [];
  for (const m of xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    const apertura = m[0].indexOf(">") + 1;
    fragmentos.push({ inicio: m.index + apertura, fin: m.index + apertura + m[1].length, texto: decodificarXml(m[1]) });
  }
  const antes = documento.slice(0, inicio);
  const enTabla = antes.lastIndexOf("<w:tc>") > antes.lastIndexOf("</w:tc>") || antes.lastIndexOf("<w:tc ") > antes.lastIndexOf("</w:tc>");
  return { inicio, fin, xml, fragmentos, enTabla, imagen: /<w:drawing\b|<w:pict\b/.test(xml) };
}

const textoDe = (p: Parrafo) => p.fragmentos.map((f) => f.texto).join("");

async function abrir(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const archivo = zip.file(DOCUMENTO);
  if (!archivo) throw new Error("El archivo no es un documento de Word");
  return { zip, xml: await archivo.async("string") };
}

/**
 * Los párrafos del documento con su número. De los vacíos solo se listan los
 * de tablas, los que tienen una imagen (los modelos traen la ficha del
 * proyecto de ejemplo como imagen) y el primero después de un párrafo que
 * termina en dos puntos ("identificado así:"): en los demás no hay qué llenar.
 */
export async function parrafosDocx(bytes: Uint8Array): Promise<ParrafoFormato[]> {
  const { xml } = await abrir(bytes);
  let anteriorAnuncia = false;
  return parrafos(xml)
    .map((p, indice) => ({ indice, texto: textoDe(p), enTabla: p.enTabla, imagen: p.imagen }))
    .filter((p) => {
      const vacio = !p.texto.trim();
      const listar = !vacio || p.enTabla || p.imagen || anteriorAnuncia;
      anteriorAnuncia = !vacio && p.texto.trim().endsWith(":");
      return listar;
    });
}

/** El documento como texto numerado para el modelo. */
export function textoParrafos(lista: ParrafoFormato[]) {
  return lista
    .map((p) => `[${p.indice}]${p.enTabla ? " (celda)" : ""}${p.imagen ? " (imagen del modelo)" : ""} ${p.texto.trim() || "(vacío)"}`)
    .join("\n");
}

/* -------------------------------------------------------------------------- */
/*                               Reescritura                                   */
/* -------------------------------------------------------------------------- */

const tokens = (texto: string) => texto.match(/\s+|[^\s]+/g) ?? [];

/** Más allá de esto la alineación cuesta demasiado: el texto nuevo va entero en el primer fragmento. */
const MAX_ALINEACION = 400_000;

/**
 * Reparte el texto nuevo entre los fragmentos del párrafo. Alinea las palabras
 * viejas con las nuevas (subsecuencia común más larga): una palabra que se
 * queda vuelve a su fragmento y una nueva va al fragmento de la palabra
 * anterior del original, o al de la siguiente si no hay anterior.
 */
export function repartirTexto(fragmentos: string[], nuevo: string): string[] {
  const viejos = fragmentos.flatMap((texto, segmento) => tokens(texto).map((t) => ({ t, segmento })));
  const nuevos = tokens(nuevo);
  const salida = fragmentos.map(() => "");
  if (fragmentos.length === 0) return salida;
  if (viejos.length * nuevos.length > MAX_ALINEACION || viejos.length === 0) {
    salida[0] = nuevo;
    return salida;
  }

  const n = viejos.length;
  const m = nuevos.length;
  const largo = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      largo[i][j] = viejos[i].t === nuevos[j] ? largo[i + 1][j + 1] + 1 : Math.max(largo[i + 1][j], largo[i][j + 1]);
    }
  }

  let i = 0;
  let j = 0;
  let segmento: number | null = null;
  const pendientes: string[] = [];
  const insertar = (texto: string) => {
    if (segmento === null) pendientes.push(texto);
    else salida[segmento] += texto;
  };
  const fijar = (s: number) => {
    if (segmento === null && pendientes.length > 0) salida[s] += pendientes.splice(0).join("");
    segmento = s;
  };

  while (i < n || j < m) {
    if (i < n && j < m && viejos[i].t === nuevos[j]) {
      fijar(viejos[i].segmento);
      salida[viejos[i].segmento] += nuevos[j];
      i++;
      j++;
    } else if (i < n && (j >= m || largo[i + 1][j] >= largo[i][j + 1])) {
      // La palabra vieja se va, pero su fragmento recibe lo que la reemplace.
      fijar(viejos[i].segmento);
      i++;
    } else {
      insertar(nuevos[j]);
      j++;
    }
  }
  if (pendientes.length > 0) salida[0] += pendientes.join("");
  return salida;
}

/** Propiedades de letra de la marca de párrafo, para darle formato a un texto en un párrafo vacío. */
function letraDelParrafo(xml: string) {
  const pPr = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(xml)?.[1] ?? "";
  return /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(pPr)?.[0] ?? "";
}

/**
 * Reescribe un párrafo. Si no tenía texto, el nuevo va en una corrida con la
 * letra de la marca de párrafo, y si tenía una imagen (la ficha del proyecto
 * de ejemplo), el texto la reemplaza.
 */
function reescribir(p: Parrafo, nuevo: string) {
  if (p.fragmentos.length === 0) {
    const corrida = `<w:r>${letraDelParrafo(p.xml)}<w:t xml:space="preserve">${escaparXml(nuevo)}</w:t></w:r>`;
    if (p.xml.endsWith("/>")) return `${p.xml.slice(0, -2).trimEnd()}>${corrida}</w:p>`;
    // Un párrafo hoja no tiene cuadros de texto, así que sus corridas no se anidan.
    const sinImagen = p.xml.replace(/<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:(?:drawing|pict)\b[\s\S]*?<\/w:r>/g, "");
    return sinImagen.replace(/<\/w:p>$/, `${corrida}</w:p>`);
  }
  const textos = repartirTexto(
    p.fragmentos.map((f) => f.texto),
    nuevo,
  );
  let xml = p.xml;
  for (let k = p.fragmentos.length - 1; k >= 0; k--) {
    const f = p.fragmentos[k];
    // `xml:space` para que Word no se coma los espacios del borde del fragmento.
    const apertura = xml.lastIndexOf("<w:t", f.inicio);
    xml = `${xml.slice(0, apertura)}<w:t xml:space="preserve">${escaparXml(textos[k])}${xml.slice(f.fin)}`;
  }
  return xml;
}

/** Aplica los cambios al documento original y devuelve el nuevo .docx. Un número de párrafo que no existe se ignora. */
export async function escribirDocx(bytes: Uint8Array, cambios: CambioParrafo[]) {
  const { zip, xml } = await abrir(bytes);
  const lista = parrafos(xml);
  const porIndice = new Map(cambios.filter((c) => lista[c.parrafo]).map((c) => [c.parrafo, c.texto]));
  let resultado = xml;
  for (const indice of [...porIndice.keys()].sort((a, b) => lista[b].inicio - lista[a].inicio)) {
    const p = lista[indice];
    resultado = resultado.slice(0, p.inicio) + reescribir(p, porIndice.get(indice)!) + resultado.slice(p.fin);
  }
  zip.file(DOCUMENTO, resultado);
  return { bytes: await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), aplicados: porIndice.size };
}
