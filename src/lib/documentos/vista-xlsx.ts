import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { colorExcel, fuenteCss, leerFormatos, type FormatoCelda } from "./estilos-xlsx";
import {
  attr,
  buscarPrimero,
  cargarImagenDataUri,
  esElemento,
  hijo,
  hijos,
  leerRelaciones,
  leerTema,
  parsearXml,
  textoPlano,
  type ElementoXml,
  type PresupuestoImagenes,
  type TemaDocx,
} from "./ooxml";
import { MAX_PUNTOS_GRAFICO, svgDeGrafico, type LeerRango, type OpcionesRango } from "./grafico-xlsx";
import { escaparHtml } from "./vista-docx";

/**
 * Visor de hojas de cálculo con el aspecto de Excel: letras de columna y números
 * de fila fijos, cuadrícula, pestañas por hoja, paneles inmovilizados, anchos,
 * altos, colores, bordes, texto enriquecido e imágenes. SheetJS da los valores y
 * las celdas combinadas. El formato, que SheetJS descarta, se lee del paquete.
 *
 * Es HTML sin scripts, por la CSP del visor: las pestañas y el zoom son botones de opción.
 * Las gráficas salen en SVG (`grafico-xlsx.ts`). No aplica formato condicional. Los .xls, .xlsb, .ods y CSV
 * salen con la misma cuadrícula, sin colores ni fuentes.
 */

/** Las hojas con formato llegan a la fila un millón o a la columna XFD. */
const MAX_FILAS = 2_000;
const MAX_COLUMNAS = 150;
const MAX_FILAS_MINIATURA = 100;
/** Una función de Vercel responde como mucho 4,5 MB, contando las imágenes incrustadas. */
const MAX_HTML = 3_800_000;
const MAX_BYTES_IMAGENES = 700_000;

/** Cuadrícula vacía que se dibuja alrededor de los datos, como en una hoja de verdad. */
const MIN_FILAS = 40;
const MIN_COLUMNAS = 20;

const ANCHO_NUMEROS = 46;
/** Lo inmovilizado no puede tapar casi todo el visor. Si pasa de aquí, la hoja se desplaza entera. */
const MAX_ALTO_INMOVIL = 260;
const MAX_ANCHO_INMOVIL = 420;

const EMU_POR_PX = 9525;

type Fila = { alto?: number; oculta: boolean; formato?: number };
type Columna = { desde: number; hasta: number; ancho?: number; oculta: boolean; formato?: number };
type Imagen = { fila: number; columna: number; x: number; y: number; ancho: number; alto: number; uri: string; titulo?: string };

type Hoja = {
  nombre: string;
  celdas: XLSX.WorkSheet;
  filas: Map<number, Fila>;
  columnas: Columna[];
  anchoBase: number;
  altoBase: number;
  filasOcultas: boolean;
  /** Hay valores después de la última fila que se lee. */
  masFilas: boolean;
  /** Índice de formato por celda (`fila,columna`). */
  formatos: Map<string, number>;
  /** Texto enriquecido ya en HTML, por celda. */
  enriquecidas: Map<string, string>;
  cuadricula: boolean;
  inmovil: { filas: number; columnas: number };
  colorPestana?: string;
  imagenes: Imagen[];
};

const FORMATO_BASE: FormatoCelda = {
  fuente: "", tamPx: 14.67, bordes: {}, ajustar: false, sangria: 0, rotacion: 0,
};

const clave = (fila: number, columna: number) => `${fila},${columna}`;
const activo = (valor: string | undefined) => valor === "1" || valor === "true";

/* -------------------------------------------------------------------------- */
/*                             Lectura del paquete                            */
/* -------------------------------------------------------------------------- */

/** Ancho en caracteres de Excel a píxeles, con el dígito de 7 px de Calibri 11. */
const anchoPx = (caracteres: number) => Math.trunc(((256 * caracteres + Math.trunc(128 / 7)) / 256) * 7);
const ptPx = (pt: number) => Math.round((pt * 4) / 3);

/** Separa las filas del resto de la hoja: hay hojas de 12 MB y de esas solo se leen las primeras. */
function partirHoja(xml: string) {
  const inicio = /<(?:\w+:)?sheetData\b[^>]*>/.exec(xml);
  if (!inicio || inicio[0].endsWith("/>")) return { datos: "", resto: xml };
  const desde = inicio.index + inicio[0].length;
  const cierre = /<\/(?:\w+:)?sheetData\s*>/g;
  cierre.lastIndex = desde;
  const fin = cierre.exec(xml);
  if (!fin) return { datos: xml.slice(desde), resto: xml.slice(0, inicio.index) };
  return { datos: xml.slice(desde, fin.index), resto: xml.slice(0, inicio.index) + xml.slice(cierre.lastIndex) };
}

const atributo = (crudo: string, nombre: string) => new RegExp(`(?:^|\\s)${nombre}="([^"]*)"`).exec(crudo)?.[1];

/** Recorre las filas sin armar un árbol: interesan su alto y el formato y texto de cada celda. */
function leerFilas(datos: string, hoja: Hoja, textos: Map<number, string>) {
  const etiqueta = /<(?:\w+:)?(row|c)\b([^>]*)>(?:<(?:\w+:)?v>(\d+)<)?/g;
  let fila = -1;
  let columna = -1;
  let m: RegExpExecArray | null;
  while ((m = etiqueta.exec(datos))) {
    const ref = atributo(m[2], "r");
    if (m[1] === "row") {
      fila = ref ? Number(ref) - 1 : fila + 1;
      columna = -1;
      if (fila >= MAX_FILAS) {
        // Muchas hojas arrastran miles de filas con formato y sin datos: esas no cuentan como recorte.
        hoja.masFilas = /<(?:\w+:)?(?:v|is)>/.test(datos.slice(m.index));
        return;
      }
      const alto = Number(atributo(m[2], "ht"));
      hoja.filas.set(fila, {
        alto: alto > 0 ? ptPx(alto) : undefined,
        oculta: activo(atributo(m[2], "hidden")),
        formato: activo(atributo(m[2], "customFormat")) ? Number(atributo(m[2], "s")) : undefined,
      });
      continue;
    }
    columna = ref ? XLSX.utils.decode_cell(ref).c : columna + 1;
    const formato = atributo(m[2], "s");
    if (formato) hoja.formatos.set(clave(fila, columna), Number(formato));
    if (m[3] && atributo(m[2], "t") === "s") {
      const html = textos.get(Number(m[3]));
      if (html) hoja.enriquecidas.set(clave(fila, columna), html);
    }
  }
}

/** Textos compartidos con más de un formato. Los demás ya los da SheetJS. */
function leerTextosEnriquecidos(xml: string, tema: TemaDocx): Map<number, string> {
  const textos = new Map<number, string>();
  const patron = /<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
  let m: RegExpExecArray | null;
  for (let i = 0; (m = patron.exec(xml)); i++) {
    if (!m[1] || !/<(?:\w+:)?r>/.test(m[1])) continue;
    const html = hijos(parsearXml(`<si>${m[1]}</si>`), "r")
      .map((tramo) => {
        const texto = escaparHtml(textoPlano(hijo(tramo, "t")));
        const { css } = fuenteCss(hijo(tramo, "rPr"), tema);
        return css ? `<span style="${css}">${texto}</span>` : texto;
      })
      .join("");
    textos.set(i, html);
  }
  return textos;
}

async function leerImagenes(
  zip: JSZip,
  ruta: string,
  presupuesto: PresupuestoImagenes,
  hoja: Hoja,
  tema: TemaDocx,
  leerRango: LeerRango,
): Promise<Imagen[]> {
  const xml = await zip.file(ruta)?.async("string");
  if (!xml) return [];
  const relaciones = await leerRelaciones(zip, ruta);
  const imagenes: Imagen[] = [];
  const numero = (el: ElementoXml | undefined, nombre: string) => Number(textoPlanoDe(hijo(el, nombre))) || 0;

  for (const ancla of parsearXml(xml).hijos.filter(esElemento)) {
    const desde = hijo(ancla, "from");
    const id = attr(buscarPrimero(hijo(ancla, "pic"), "blip"), "embed");
    const destino = id ? relaciones.get(id) : undefined;
    const idGrafica = attr(buscarPrimero(hijo(ancla, "graphicFrame"), "chart"), "r:id");
    const grafica = idGrafica ? relaciones.get(idGrafica) : undefined;
    if (!desde || !(grafica ?? destino) || (grafica ?? destino)?.externa) continue;
    let uri = destino ? await cargarImagenDataUri(zip, destino.destino, presupuesto) : null;
    if (!uri && !grafica) continue;

    const fila = numero(desde, "row");
    const columna = numero(desde, "col");
    const x = numero(desde, "colOff") / EMU_POR_PX;
    const y = numero(desde, "rowOff") / EMU_POR_PX;
    const medida = hijo(ancla, "ext");
    let ancho = Number(attr(medida, "cx")) / EMU_POR_PX;
    let alto = Number(attr(medida, "cy")) / EMU_POR_PX;
    const hasta = hijo(ancla, "to");
    if (hasta) {
      ancho = numero(hasta, "colOff") / EMU_POR_PX - x;
      for (let c = columna; c < Math.min(numero(hasta, "col"), MAX_COLUMNAS); c++) ancho += anchoDe(hoja, c);
      alto = numero(hasta, "rowOff") / EMU_POR_PX - y;
      for (let f = fila; f < Math.min(numero(hasta, "row"), MAX_FILAS); f++) alto += altoDe(hoja, f);
    }
    if (!(ancho > 0 && alto > 0)) continue;
    if (grafica) {
      const xmlGrafica = await zip.file(grafica.destino)?.async("string");
      if (!xmlGrafica) continue;
      try {
        const svg = svgDeGrafico(parsearXml(xmlGrafica), { ancho, alto, tema, leerRango });
        uri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
      } catch (err) {
        console.warn("vista-xlsx: no se pudo dibujar una gráfica:", err);
        continue;
      }
      // Comparten el tope de las imágenes: la página entera no puede pasar de lo que responde una función.
      if (presupuesto.bytesUsados + uri.length > presupuesto.maxBytesTotales) continue;
      presupuesto.bytesUsados += uri.length;
    }
    if (uri) imagenes.push({ fila, columna, x, y, ancho, alto, uri, ...(grafica && { titulo: "Gráfica" }) });
  }
  return imagenes;
}

/** `textoPlano` solo reúne texto de párrafos. Las coordenadas del dibujo son texto suelto. */
const textoPlanoDe = (el: ElementoXml | undefined) =>
  (el?.hijos ?? []).map((n) => (n.tipo === "texto" ? n.valor : "")).join("");

/**
 * Los valores actuales de `Datos!$A$2:$A$9`, también de una hoja oculta.
 * Devuelve `null` si la referencia es externa, de dos dimensiones, supera lo leído
 * o contiene una fórmula sin valor guardado, para que la gráfica conserve su copia.
 */
function valoresDeRango(
  hojas: Record<string, XLSX.WorkSheet>,
  referencia: string,
  maxFilas: number,
  { comoTexto = false, soloVisibles = true, parcial = false }: OpcionesRango = {},
): (string | number | null)[] | null {
  const partes = /^(?:'((?:[^']|'')+)'|([^!'\[]+))!(\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)$/.exec(referencia.trim());
  if (!partes) return null;
  const nombreHoja = partes[1]?.replaceAll("''", "'") ?? partes[2];
  if (nombreHoja.includes("[") || nombreHoja.includes("]")) return null;
  const hoja = hojas[nombreHoja] ?? Object.entries(hojas).find(([k]) => k.toLowerCase() === nombreHoja.toLowerCase())?.[1];
  if (!hoja) return null;
  const { s, e } = XLSX.utils.decode_range(partes[3].replaceAll("$", ""));
  if (s.r !== e.r && s.c !== e.c) return null;
  const usado = hoja["!ref"] ? XLSX.utils.decode_range(hoja["!ref"]) : null;
  const finFila = parcial ? Math.min(e.r, maxFilas - 1, usado ? Math.max(s.r, usado.e.r) : e.r) : e.r;
  const finCol = parcial ? Math.min(e.c, MAX_COLUMNAS - 1, usado ? Math.max(s.c, usado.e.c) : e.c) : e.c;
  if (!parcial && (finFila >= maxFilas || finCol >= MAX_COLUMNAS || (finFila - s.r + 1) * (finCol - s.c + 1) > MAX_PUNTOS_GRAFICO)) return null;
  const filasOcultas = hoja["!rows"];
  const colsOcultas = hoja["!cols"];
  const valores: (string | number | null)[] = [];
  for (let r = s.r; r <= finFila && valores.length < MAX_PUNTOS_GRAFICO; r++) {
    if (soloVisibles && filasOcultas?.[r]?.hidden) continue;
    for (let c = s.c; c <= finCol && valores.length < MAX_PUNTOS_GRAFICO; c++) {
      if (soloVisibles && colsOcultas?.[c]?.hidden) continue;
      const celda = hoja[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (esFormulaSinValor(celda)) {
        if (!parcial) return null;
        valores.push(null);
        continue;
      }
      if (!celda || celda.t === "z" || celda.v === undefined) valores.push(null);
      else if (celda.t === "n") valores.push(comoTexto ? textoDeCelda(celda) : Number(celda.v));
      else if (celda.t === "b") valores.push(celda.v ? "VERDADERO" : "FALSO");
      else if (celda.t === "e") valores.push(null);
      else valores.push(celda.w ?? String(celda.v));
    }
  }
  return valores;
}

function hojaVacia(nombre: string, celdas: XLSX.WorkSheet): Hoja {
  const completa = XLSX.utils.decode_range(celdas["!fullref"] ?? celdas["!ref"] ?? "A1");
  const hoja: Hoja = {
    masFilas: completa.e.r >= MAX_FILAS, nombre, celdas, filas: new Map(), columnas: [], anchoBase: 64, altoBase: 20, filasOcultas: false,
    formatos: new Map(), enriquecidas: new Map(), cuadricula: true, inmovil: { filas: 0, columnas: 0 }, imagenes: [],
  };
  celdas["!cols"]?.forEach((c, i) => {
    if (c) hoja.columnas.push({ desde: i, hasta: i, ancho: c.wpx, oculta: Boolean(c.hidden) });
  });
  celdas["!rows"]?.forEach((f, i) => {
    if (f) hoja.filas.set(i, { alto: f.hpx, oculta: Boolean(f.hidden) });
  });
  return hoja;
}

/** Completa las hojas con el formato del paquete. Devuelve la tabla de formatos del libro. */
async function leerFormatoDelLibro(bytes: Uint8Array, hojas: Hoja[], todas: Record<string, XLSX.WorkSheet>, maxFilas: number): Promise<FormatoCelda[]> {
  const zip = await JSZip.loadAsync(bytes);
  const texto = async (ruta: string) => (await zip.file(ruta)?.async("string")) ?? null;
  const libro = await texto("xl/workbook.xml");
  const estilos = await texto("xl/styles.xml");
  if (!libro || !estilos) return [];

  const relaciones = await leerRelaciones(zip, "xl/workbook.xml");
  const rutaTema = [...relaciones.values()].find((r) => r.tipo.endsWith("/theme"))?.destino;
  const tema = leerTema(rutaTema ? await texto(rutaTema) : null);
  const compartidos = await texto("xl/sharedStrings.xml");
  const enriquecidos = compartidos ? leerTextosEnriquecidos(compartidos, tema) : new Map<number, string>();
  const presupuesto: PresupuestoImagenes = {
    maxImagenes: 30, maxBytesPorImagen: MAX_BYTES_IMAGENES, maxBytesTotales: MAX_BYTES_IMAGENES,
    usadas: 0, bytesUsados: 0, cache: new Map(),
  };

  for (const nodo of hijos(hijo(parsearXml(libro), "sheets"), "sheet")) {
    const hoja = hojas.find((h) => h.nombre === attr(nodo, "name"));
    const ruta = relaciones.get(attr(nodo, "r:id") ?? "")?.destino;
    const xml = hoja && ruta ? await texto(ruta) : null;
    if (!hoja || !ruta || !xml) continue;

    const { datos, resto } = partirHoja(xml);
    hoja.filas.clear();
    hoja.masFilas = false;
    leerFilas(datos, hoja, enriquecidos);

    const raiz = parsearXml(resto);
    hoja.columnas = hijos(hijo(raiz, "cols"), "col").map((c) => ({
      desde: Number(attr(c, "min")) - 1,
      hasta: Number(attr(c, "max")) - 1,
      ancho: attr(c, "width") ? anchoPx(Number(attr(c, "width"))) : undefined,
      oculta: activo(attr(c, "hidden")) || attr(c, "width") === "0",
      formato: attr(c, "style") ? Number(attr(c, "style")) : undefined,
    }));
    const base = hijo(raiz, "sheetFormatPr");
    // Sin ancho por defecto, Excel suma el margen a los caracteres base y sube al múltiplo de 8.
    hoja.anchoBase = Math.ceil(((Number(attr(base, "baseColWidth")) || 8) * 7 + 5) / 8) * 8;
    if (Number(attr(base, "defaultColWidth")) > 0) hoja.anchoBase = anchoPx(Number(attr(base, "defaultColWidth")));
    if (Number(attr(base, "defaultRowHeight")) > 0) hoja.altoBase = ptPx(Number(attr(base, "defaultRowHeight")));
    hoja.filasOcultas = activo(attr(base, "zeroHeight"));
    hoja.colorPestana = colorExcel(hijo(hijo(raiz, "sheetPr"), "tabColor"), tema);

    const vista = hijo(hijo(raiz, "sheetViews"), "sheetView");
    hoja.cuadricula = !/^(0|false)$/.test(attr(vista, "showGridLines") ?? "");
    const panel = hijo(vista, "pane");
    if (attr(panel, "state")?.startsWith("frozen")) {
      hoja.inmovil = { filas: Number(attr(panel, "ySplit")) || 0, columnas: Number(attr(panel, "xSplit")) || 0 };
    }

    const dibujo = attr(hijo(raiz, "drawing"), "r:id");
    if (dibujo) {
      const destino = (await leerRelaciones(zip, ruta)).get(dibujo)?.destino;
      if (destino) hoja.imagenes = await leerImagenes(zip, destino, presupuesto, hoja, tema, (referencia, opciones) => valoresDeRango(todas, referencia, maxFilas, opciones));
    }
  }
  return leerFormatos(estilos, tema);
}

/* -------------------------------------------------------------------------- */
/*                                  Medidas                                   */
/* -------------------------------------------------------------------------- */

const columnaDe = (hoja: Hoja, c: number) => hoja.columnas.find((x) => c >= x.desde && c <= x.hasta);

/** Ancho en píxeles. Una columna oculta mide 0. */
function anchoDe(hoja: Hoja, c: number) {
  const columna = columnaDe(hoja, c);
  return columna?.oculta ? 0 : Math.round(columna?.ancho ?? hoja.anchoBase);
}

function altoDe(hoja: Hoja, f: number) {
  const fila = hoja.filas.get(f);
  if (fila ? fila.oculta : hoja.filasOcultas) return 0;
  return Math.round(fila?.alto ?? hoja.altoBase);
}

/**
 * Última fila y columna con algo que ver: valor, relleno, borde, combinación o
 * imagen. `columnaContenido` no cuenta el relleno solo: hay plantillas que pintan
 * de gris decenas de columnas vacías a la derecha, y no son parte del ancho útil.
 */
function limites(hoja: Hoja, formatos: FormatoCelda[]) {
  let fila = 0;
  let columna = 0;
  let columnaContenido = 0;
  const incluir = (f: number, c: number, soloRelleno = false) => {
    if (f >= MAX_FILAS || c >= MAX_COLUMNAS) return;
    fila = Math.max(fila, f);
    columna = Math.max(columna, c);
    if (!soloRelleno) columnaContenido = Math.max(columnaContenido, c);
  };
  for (const ref of Object.keys(hoja.celdas)) {
    if (ref.startsWith("!") || (hoja.celdas[ref].v === undefined && !hoja.celdas[ref].f)) continue;
    const { r, c } = XLSX.utils.decode_cell(ref);
    incluir(r, c);
  }
  for (const [ref, i] of hoja.formatos) {
    const formato = formatos[i];
    const conBorde = formato && Object.keys(formato.bordes).length > 0;
    if (!formato || (!formato.fondo && !conBorde)) continue;
    const [f, c] = ref.split(",").map(Number);
    incluir(f, c, !conBorde);
  }
  for (const m of hoja.celdas["!merges"] ?? []) incluir(m.e.r, m.e.c);
  for (const i of hoja.imagenes) incluir(i.fila, i.columna);
  return { fila, columna, columnaContenido };
}

/* -------------------------------------------------------------------------- */
/*                                   Celdas                                   */
/* -------------------------------------------------------------------------- */

/** Reúne las declaraciones repetidas en clases: miles de celdas comparten unas pocas. */
class HojaDeEstilos {
  private clases = new Map<string, string>();

  clase(css: string): string {
    let nombre = this.clases.get(css);
    if (!nombre) this.clases.set(css, (nombre = `k${this.clases.size}`));
    return nombre;
  }

  css() {
    return [...this.clases].map(([css, nombre]) => `.${nombre}{${css}}`).join("\n");
  }
}

const MESES_LARGOS: Record<string, string> = {
  january: "enero", february: "febrero", march: "marzo", april: "abril",
  may: "mayo", june: "junio", july: "julio", august: "agosto",
  september: "septiembre", october: "octubre", november: "noviembre", december: "diciembre",
};
const MESES_CORTOS: Record<string, string> = {
  jan: "ene", feb: "feb", mar: "mar", apr: "abr",
  may: "may", jun: "jun", jul: "jul", aug: "ago",
  sep: "sep", oct: "oct", nov: "nov", dec: "dic",
};
const DIAS_LARGOS: Record<string, string> = {
  monday: "lunes", tuesday: "martes", wednesday: "miércoles", thursday: "jueves",
  friday: "viernes", saturday: "sábado", sunday: "domingo",
};
const DIAS_CORTOS: Record<string, string> = {
  mon: "lun", tue: "mar", wed: "mié", thu: "jue", fri: "vie", sat: "sáb", sun: "dom",
};
const PALABRA_FECHA = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/gi;

const esFecha = (celda: XLSX.CellObject | undefined) =>
  Boolean(celda && celda.t === "n" && celda.z !== undefined && XLSX.SSF.is_date(String(celda.z)));

const esFormulaSinValor = (celda: XLSX.CellObject | undefined) =>
  Boolean(celda?.f) && (celda?.t === "z" || celda?.v === undefined);

function fechaEnEspanol(texto: string, formato: string): string {
  const mesLargo = /m{4}/i.test(formato.replace(/"[^"]*"/g, ""));
  return texto.replace(PALABRA_FECHA, (palabra) => {
    const k = palabra.toLowerCase();
    if (k === "may") return mesLargo ? "mayo" : "may";
    return MESES_LARGOS[k] ?? MESES_CORTOS[k] ?? DIAS_LARGOS[k] ?? DIAS_CORTOS[k] ?? palabra;
  });
}

/** SheetJS escribe los números y los meses a la inglesa. En Colombia van 1.234.567,89 y meses en español. */
function textoDeCelda(celda: XLSX.CellObject | undefined): string {
  if (!celda || celda.t === "z") return "";
  const texto = celda.w ?? String(celda.v ?? "");
  if (celda.t === "b") return celda.v ? "VERDADERO" : "FALSO";
  if (esFecha(celda)) return fechaEnEspanol(texto, String(celda.z));
  if (celda.t !== "n") return texto;
  return texto
    .trim()
    .replace(/\d[\d,]*(?:\.\d+)?/g, (n) => n.replace(/[.,]/g, (signo) => (signo === "," ? "." : ",")));
}

function enlaceDe(celda: XLSX.CellObject | undefined): string | undefined {
  const destino = celda?.l?.Target;
  return destino && /^(https?:|mailto:)/i.test(destino) ? destino : undefined;
}

/** Tamaño en píxeles de la miniatura: solo se dibuja lo que cabe. */
type Marco = { ancho: number; alto: number };

/** Más reducida, una hoja ancha no se reconoce en la tarjeta. */
const MIN_ESCALA_MINIATURA = 0.5;

/** Quita del final las filas o columnas que quedarían por fuera del marco. */
function recortarAlMarco(indices: number[], medida: (i: number) => number, limite: number) {
  let suma = 0;
  const caben = indices.findIndex((i) => (suma += medida(i)) >= limite);
  if (caben >= 0) indices.length = caben + 1;
}

type Combinada = { filas: number; columnas: number; ultimaFila: number; ultimaColumna: number; desde: XLSX.CellAddress };

function tablaDeHoja(hoja: Hoja, formatos: FormatoCelda[], estilos: HojaDeEstilos, maxHtml: number, marco?: Marco) {
  const base = formatos[0] ?? FORMATO_BASE;
  const usado = limites(hoja, formatos);
  const columnas: number[] = [];
  for (let c = 0; c < Math.min(Math.max(usado.columna + 3, MIN_COLUMNAS), MAX_COLUMNAS); c++) {
    if (anchoDe(hoja, c) > 0) columnas.push(c);
  }
  const filas: number[] = [];
  for (let f = 0; f < Math.min(Math.max(usado.fila + 6, MIN_FILAS), MAX_FILAS); f++) {
    if (altoDe(hoja, f) > 0) filas.push(f);
  }
  const anchoUsado = columnas.filter((c) => c <= usado.columnaContenido).reduce((s, c) => s + anchoDe(hoja, c), ANCHO_NUMEROS);
  let escala = 1;
  if (marco) {
    escala = Math.min(1, Math.max(MIN_ESCALA_MINIATURA, marco.ancho / anchoUsado));
    recortarAlMarco(columnas, (c) => anchoDe(hoja, c), marco.ancho / escala);
    recortarAlMarco(filas, (f) => altoDe(hoja, f), marco.alto / escala);
  }
  const anchos = new Map(columnas.map((c) => [c, anchoDe(hoja, c)]));
  const posicionColumna = new Map(columnas.map((c, i) => [c, i]));
  const posicionFila = new Map(filas.map((f, i) => [f, i]));

  const formatoDe = (f: number, c: number) =>
    formatos[hoja.formatos.get(clave(f, c)) ?? hoja.filas.get(f)?.formato ?? columnaDe(hoja, c)?.formato ?? 0] ?? base;
  const celdaDe = (f: number, c: number): XLSX.CellObject | undefined => hoja.celdas[XLSX.utils.encode_cell({ r: f, c })];

  // Celdas combinadas, contando solo las filas y columnas que se ven.
  const combinadas = new Map<string, Combinada>();
  const tapadas = new Map<string, string>();
  for (const m of hoja.celdas["!merges"] ?? []) {
    const fs = filas.filter((f) => f >= m.s.r && f <= m.e.r);
    const cs = columnas.filter((c) => c >= m.s.c && c <= m.e.c);
    if (!fs.length || !cs.length) continue;
    const inicio = clave(fs[0], cs[0]);
    combinadas.set(inicio, {
      filas: fs.length, columnas: cs.length, ultimaFila: fs[fs.length - 1], ultimaColumna: cs[cs.length - 1], desde: m.s,
    });
    for (const f of fs) for (const c of cs) if (clave(f, c) !== inicio) tapadas.set(clave(f, c), inicio);
  }
  const ocupada = (f: number, c: number) =>
    tapadas.has(clave(f, c)) || combinadas.has(clave(f, c)) || textoDeCelda(celdaDe(f, c)) !== "" || esFormulaSinValor(celdaDe(f, c));

  // Paneles inmovilizados: las filas van en el encabezado de la tabla y las columnas se fijan por su posición.
  let filasFijas = filas.filter((f) => f < hoja.inmovil.filas);
  const cruza = [...combinadas].some(
    ([ref, m]) => Number(ref.split(",")[0]) < hoja.inmovil.filas && m.ultimaFila >= hoja.inmovil.filas,
  );
  if (cruza || filasFijas.reduce((s, f) => s + altoDe(hoja, f), 0) > MAX_ALTO_INMOVIL) filasFijas = [];
  let columnasFijas = columnas.filter((c) => c < hoja.inmovil.columnas);
  if (columnasFijas.reduce((s, c) => s + anchos.get(c)!, 0) > MAX_ANCHO_INMOVIL) columnasFijas = [];
  const izquierda = new Map<number, number>();
  columnasFijas.reduce((x, c) => (izquierda.set(c, x), x + anchos.get(c)!), ANCHO_NUMEROS);

  // Cada imagen cuelga de la celda visible que la cubre, con su desplazamiento.
  const imagenes = new Map<string, string>();
  for (const i of hoja.imagenes) {
    const fila = filas.find((f) => f >= i.fila);
    const columna = columnas.find((c) => c >= i.columna);
    if (fila === undefined || columna === undefined) continue;
    const destino = tapadas.get(clave(fila, columna)) ?? clave(fila, columna);
    const [f0, c0] = destino.split(",").map(Number);
    let { x, y } = i;
    for (let c = c0; c < columna; c++) x += anchos.get(c) ?? 0;
    for (let f = f0; f < fila; f++) y += altoDe(hoja, f);
    const css = `left:${Math.round(x)}px;top:${Math.round(y)}px;width:${Math.round(i.ancho)}px;height:${Math.round(i.alto)}px`;
    imagenes.set(destino, `${imagenes.get(destino) ?? ""}<img alt="${i.titulo ?? ""}" src="${i.uri}" style="${css}">`);
  }

  /** Columnas vacías a un lado por las que puede seguir un texto que no cabe. */
  const espacioLibre = (f: number, c: number, paso: 1 | -1) => {
    const libres: number[] = [];
    for (let i = posicionColumna.get(c)! + paso; i >= 0 && i < columnas.length && !ocupada(f, columnas[i]); i += paso) {
      libres.push(columnas[i]);
    }
    return libres;
  };
  const sumar = (cs: number[]) => cs.reduce((s, c) => s + anchos.get(c)!, 0);

  let hayFormulaSinValor = false;

  function celdaHtml(f: number, c: number, sinLinea: Set<number>): string {
    const combinada = combinadas.get(clave(f, c));
    const origen = combinada?.desde ?? { r: f, c };
    const celda = celdaDe(origen.r, origen.c);
    const formato = formatoDe(origen.r, origen.c);
    const sinValor = esFormulaSinValor(celda);
    const texto = sinValor ? "" : textoDeCelda(celda);
    const imagen = imagenes.get(clave(f, c)) ?? "";
    const css: string[] = [];
    if (formato.fuente && formato.fuente !== base.fuente && (texto || sinValor)) css.push(formato.fuente);
    if (formato.fondo) css.push(`background:${formato.fondo}`);

    // Cada línea entre dos celdas la dibuja la de la izquierda o la de arriba. El relleno tapa la cuadrícula.
    const ultimaColumna = combinada?.ultimaColumna ?? c;
    const ultimaFila = combinada?.ultimaFila ?? f;
    const vecinaDerecha = columnas[posicionColumna.get(ultimaColumna)! + 1];
    const vecinaAbajo = filas[posicionFila.get(ultimaFila)! + 1];
    const derecha = vecinaDerecha === undefined ? undefined : formatoDe(f, vecinaDerecha);
    const abajo = vecinaAbajo === undefined ? undefined : formatoDe(vecinaAbajo, c);
    const lineaDerecha = formatoDe(f, ultimaColumna).bordes.right ?? derecha?.bordes.left;
    const lineaAbajo = formatoDe(ultimaFila, c).bordes.bottom ?? abajo?.bordes.top;
    const rellenoDerecha = formato.fondo ?? derecha?.fondo;
    const rellenoAbajo = formato.fondo ?? abajo?.fondo;
    if (lineaDerecha) css.push(`border-right:${lineaDerecha}`);
    else if (rellenoDerecha) css.push(`border-right-color:${rellenoDerecha}`);
    else if (sinLinea.has(c)) css.push("border-right-color:transparent");
    if (lineaAbajo) css.push(`border-bottom:${lineaAbajo}`);
    else if (rellenoAbajo) css.push(`border-bottom-color:${rellenoAbajo}`);
    if (f === filas[0] && formato.bordes.top) css.push(`border-top:${formato.bordes.top}`);
    if (c === columnas[0] && formato.bordes.left) css.push(`border-left:${formato.bordes.left}`);

    const fija = izquierda.get(c);
    if (fija !== undefined && ultimaColumna <= columnasFijas[columnasFijas.length - 1]) {
      css.push(`position:sticky;left:${fija}px;z-index:1`);
      if (!formato.fondo) css.push("background:#fff");
    }

    let contenido = "";
    let atributos = "";
    if (sinValor) {
      hayFormulaSinValor = true;
      const formula = `=${celda!.f}`;
      const vertical = { top: "top", center: "middle", justify: "top", distributed: "middle" }[formato.vertical ?? ""];
      if (vertical) css.push(`vertical-align:${vertical}`);
      css.push("text-overflow:ellipsis");
      contenido = `<span class="f">${escaparHtml(formula)}</span>`;
      atributos += ` title="${escaparHtml(`Fórmula sin valor guardado: ${formula}. Se calcula al abrir el archivo en Excel.`)}"`;
    } else if (texto) {
      const porDefecto = celda?.t === "n" ? "right" : celda?.t === "b" || celda?.t === "e" ? "center" : "left";
      const pedida = formato.horizontal === "general" ? undefined : formato.horizontal;
      const alinear = { center: "center", centerContinuous: "center", distributed: "center", right: "right", justify: "justify", left: "left", fill: "left" }[pedida ?? ""] ?? porDefecto;
      if (alinear !== "left") css.push(`text-align:${alinear}`);
      const vertical = { top: "top", center: "middle", justify: "top", distributed: "middle" }[formato.vertical ?? ""];
      if (vertical) css.push(`vertical-align:${vertical}`);
      if (formato.sangria) css.push(`padding-${alinear === "right" ? "right" : "left"}:${3 + formato.sangria * 9}px`);

      const ajustar = formato.ajustar || pedida === "justify" || pedida === "distributed";
      contenido = hoja.enriquecidas.get(clave(origen.r, origen.c)) ?? escaparHtml(texto);
      if (!ajustar) contenido = contenido.replace(/\r?\n/g, " ");
      const enlace = enlaceDe(celda);
      if (enlace) contenido = `<a href="${escaparHtml(enlace)}" target="_blank" rel="noopener noreferrer">${contenido}</a>`;

      const giro = formato.rotacion;
      if (giro === 90 || giro === 180 || giro === 255) {
        const cssGiro = giro === 255 ? "text-orientation:upright" : giro === 90 ? "transform:rotate(180deg)" : "";
        contenido = `<div class="g" style="${cssGiro}">${contenido}</div>`;
      } else if (ajustar) {
        css.push("white-space:pre-wrap;overflow-wrap:break-word");
      } else if (celda?.t === "n") {
        // Un número cortado se leería como otro: se marca con puntos y el valor queda en el título.
        css.push("text-overflow:ellipsis");
        atributos += ` title="${escaparHtml(texto)}"`;
      } else if (!combinada && texto.length * formato.tamPx * 0.5 > anchos.get(c)! - 6) {
        const aDerecha = alinear === "right" ? [] : espacioLibre(f, c, 1);
        const aIzquierda = alinear === "left" || alinear === "justify" ? [] : espacioLibre(f, c, -1);
        let mas = sumar(aDerecha);
        let menos = sumar(aIzquierda);
        if (alinear === "center") mas = menos = Math.min(mas, menos);
        if (mas + menos > 0) {
          const ancho = anchos.get(c)! + mas + menos - 7;
          contenido = `<div class="d" style="width:${ancho}px${menos ? `;margin-left:-${menos}px` : ""}">${contenido}</div>`;
          css.push("overflow:visible");
        }
      }
    }
    const notas = (celda?.c ?? []).map((n) => n.t).filter(Boolean).join("\n");
    if (notas) {
      atributos = ` title="${escaparHtml(notas)}"`;
      contenido += '<i class="nota"></i>';
    }
    if (imagen) css.push("overflow:visible");
    if (notas || imagen) if (!css.some((r) => r.startsWith("position:"))) css.push("position:relative");

    if (css.length) atributos += ` class="${estilos.clase(css.join(";"))}"`;
    if (combinada && combinada.columnas > 1) atributos += ` colspan="${combinada.columnas}"`;
    if (combinada && combinada.filas > 1) atributos += ` rowspan="${combinada.filas}"`;
    return `<td${atributos}>${contenido}${imagen}</td>`;
  }

  function filaHtml(f: number) {
    // La cuadrícula no cruza un texto que sigue sobre las celdas vacías de al lado.
    const sinLinea = new Set<number>();
    for (const c of columnas) {
      if (tapadas.has(clave(f, c)) || combinadas.has(clave(f, c))) continue;
      const celda = celdaDe(f, c);
      const formato = formatoDe(f, c);
      if (!celda || celda.t === "n" || formato.ajustar || formato.rotacion || /^(center|right)/.test(formato.horizontal ?? "")) continue;
      let falta = textoDeCelda(celda).length * formato.tamPx * 0.5 - (anchos.get(c)! - 6);
      let anterior = c;
      if (falta <= 0) continue;
      for (const libre of espacioLibre(f, c, 1)) {
        if (falta <= 0) break;
        sinLinea.add(anterior);
        falta -= anchos.get(libre)!;
        anterior = libre;
      }
    }
    const celdas = columnas.map((c) => (tapadas.has(clave(f, c)) ? "" : celdaHtml(f, c, sinLinea))).join("");
    return `<tr style="height:${altoDe(hoja, f)}px"><th scope="row">${f + 1}</th>${celdas}</tr>`;
  }

  const cabecera = `<tr class="letras"><th></th>${columnas.map((c) => `<th scope="col">${XLSX.utils.encode_col(c)}</th>`).join("")}</tr>`;
  const fijas = filasFijas.map(filaHtml).join("");
  const cuerpo: string[] = [];
  let largo = fijas.length;
  let ultima = filasFijas[filasFijas.length - 1] ?? -1;
  let recortada = false;
  for (const f of filas.slice(filasFijas.length)) {
    const html = filaHtml(f);
    if (largo + html.length > maxHtml) {
      recortada = f <= usado.fila;
      break;
    }
    largo += html.length;
    cuerpo.push(html);
    ultima = f;
  }

  const completa = XLSX.utils.decode_range(hoja.celdas["!fullref"] ?? hoja.celdas["!ref"] ?? "A1");
  const avisos: string[] = [];
  const hayRecorteFilas = recortada || hoja.masFilas;
  const hayRecorteCols = usado.columna >= MAX_COLUMNAS - 1 && completa.e.c >= MAX_COLUMNAS;
  if (hayRecorteFilas) {
    avisos.push(`Se muestran las primeras ${(ultima + 1).toLocaleString("es-CO")} filas de esta hoja.`);
  }
  if (hayRecorteCols) {
    avisos.push(`Se muestran las primeras ${MAX_COLUMNAS} columnas.`);
  }
  if (hayRecorteFilas || hayRecorteCols) {
    avisos.push("Descarga el archivo para verla completa.");
  }
  if (hayFormulaSinValor) {
    avisos.push("Algunas fórmulas no traen valor guardado y se calculan al abrir el archivo en Excel.");
  }
  const aviso = avisos.length && !marco ? `<p class="aviso">${avisos.join(" ")}</p>` : "";
  const ancho = ANCHO_NUMEROS + sumar(columnas);
  const grupo = `<colgroup><col style="width:${ANCHO_NUMEROS}px">${columnas.map((c) => `<col style="width:${anchos.get(c)}px">`).join("")}</colgroup>`;
  const clases = hoja.cuadricula ? "" : ' class="lisa"';
  const html = `<table${clases} style="width:${ancho}px${escala < 1 ? `;zoom:${escala.toFixed(3)}` : ""}">${grupo}<thead>${cabecera}${fijas}</thead><tbody>${cuerpo.join("")}</tbody></table>${aviso}`;
  return { html, anchoUsado };
}

/* -------------------------------------------------------------------------- */
/*                                   Página                                   */
/* -------------------------------------------------------------------------- */

/** Lo que comparten el visor y la miniatura: celdas, encabezados y contenido. */
const estilosDeTabla = (formatos: FormatoCelda[]) => `table { --linea: #e1e4e8; border-collapse: separate; border-spacing: 0; table-layout: fixed; font: 14.67px Calibri, Carlito, 'Segoe UI', system-ui, sans-serif; font-size-adjust: 0.466; ${formatos[0]?.fuente ?? ""} }
table.lisa { --linea: #fff; }
td { box-sizing: border-box; padding: 1px 3px; border: 0 solid var(--linea); border-width: 0 1px 1px 0; vertical-align: bottom; white-space: pre; overflow: hidden; line-height: 1.2; }
th { box-sizing: border-box; padding: 0; border: 0 solid #cbd0d6; border-width: 0 1px 1px 0; background: #f3f4f6; color: #55606e; font: 400 11px/1 system-ui, sans-serif; font-size-adjust: none; text-align: center; vertical-align: middle; user-select: none; }
tr > th:first-child { position: sticky; left: 0; z-index: 2; }
thead { position: sticky; top: 0; z-index: 3; background: #fff; }
.letras { height: 22px; }
tbody tr:hover > th, thead tr:not(.letras):hover > th { background: #dfe4ea; color: #0f172a; }
td a { color: inherit; }
td img { position: absolute; max-width: none; }
.d { overflow: hidden; }
.f { color: #64748b; font-style: italic; }
.g { display: inline-block; writing-mode: vertical-rl; }
.nota { position: absolute; top: 0; right: 0; border: 3px solid; border-color: #dc2626 #dc2626 transparent transparent; }`;

/** Niveles fijos de zoom del visor. Abre en 100 %, como Excel. */
const NIVELES_ZOOM = [100, 75, 50];

/**
 * «Ajustar» sin scripts: CSS no divide el ancho del visor por el de la hoja en
 * todos los navegadores, así que cada hoja lleva sus cortes de 5 en 5 %.
 */
function ajusteAlAncho(i: number, anchoUsado: number) {
  const margen = 20; // Barra de desplazamiento vertical.
  const reglas: string[] = [];
  for (let pct = 95; pct >= 30; pct -= 5) {
    const desde = Math.ceil((anchoUsado * (pct + 5)) / 100) + margen;
    reglas.push(`@media (max-width:${desde - 1}px){#zajustar:checked~main>#p${i}>table{zoom:${pct / 100}}}`);
  }
  return reglas.join("\n");
}

function paginaDeHojas(titulo: string, hojas: Hoja[], formatos: FormatoCelda[]) {
  const estilos = new HojaDeEstilos();
  // Primero las hojas pequeñas: lo que no gastan queda para las grandes, que son las que se recortan.
  const paneles: string[] = [];
  const ajustes: string[] = [];
  let disponible = MAX_HTML;
  const porTamano = hojas.map((hoja, i) => ({ hoja, i, celdas: Object.keys(hoja.celdas).length })).sort((x, y) => x.celdas - y.celdas);
  porTamano.forEach(({ hoja, i }, hechas) => {
    const { html, anchoUsado } = tablaDeHoja(hoja, formatos, estilos, disponible / (hojas.length - hechas));
    disponible -= html.length;
    ajustes[i] = ajusteAlAncho(i, anchoUsado);
    paneles[i] = `<section id="p${i}" tabindex="0" aria-label="${escaparHtml(hoja.nombre)}">${html}</section>`;
  });
  const botones = hojas.map((_, i) => `<input type="radio" name="hoja" id="h${i}"${i === 0 ? " checked" : ""}>`).join("");
  const opcionesZoom = [
    ...NIVELES_ZOOM.map((n) => ({ id: `z${n}`, texto: `${n} %`, titulo: `Zoom al ${n} %` })),
    { id: "zajustar", texto: "Ajustar", titulo: "Ajustar al ancho" },
  ];
  const botonesZoom = opcionesZoom
    .map((o, i) => `<input type="radio" name="zoom" id="${o.id}" aria-label="${o.titulo}"${i === 0 ? " checked" : ""}>`)
    .join("");
  const zoom = opcionesZoom.map((o) => `<label for="${o.id}" title="${o.titulo}">${o.texto}</label>`).join("");
  const seleccionZoom = [
    ...opcionesZoom.map(
      (o) =>
        `#${o.id}:checked~footer [for=${o.id}]{background:#fff;color:#0f172a;font-weight:600}` +
        `#${o.id}:focus-visible~footer [for=${o.id}]{outline:2px solid #2563eb;outline-offset:-2px}`,
    ),
    ...NIVELES_ZOOM.filter((n) => n !== 100).map((n) => `#z${n}:checked~main table{zoom:${n / 100}}`),
    ...ajustes,
  ].join("\n");
  const pestanas = hojas
    .map((h, i) => `<label for="h${i}"${h.colorPestana ? ` style="--pestana:${h.colorPestana}"` : ""}>${escaparHtml(h.nombre)}</label>`)
    .join("");
  const seleccion = hojas
    .map(
      (_, i) =>
        `#h${i}:checked~main>#p${i}{display:block}` +
        `#h${i}:checked~footer [for=h${i}]{background:#fff;color:#0f172a;font-weight:600;box-shadow:inset 0 -3px var(--pestana,#1a7f4b)}` +
        `#h${i}:focus-visible~footer [for=h${i}]{outline:2px solid #2563eb;outline-offset:-2px}`,
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaparHtml(titulo)}</title>
<style>
:root { color-scheme: light; }
html, body { height: 100%; }
body { margin: 0; display: flex; flex-direction: column; background: #fff; color: #000; }
input { position: absolute; opacity: 0; pointer-events: none; }
main { flex: 1; min-height: 0; }
section { display: none; height: 100%; overflow: auto; outline: none; background: #fff; }
${estilosDeTabla(formatos)}
.aviso { position: sticky; left: 0; width: fit-content; margin: 0; padding: 12px 16px; font: 12px/1.5 system-ui, sans-serif; color: #475569; }
footer { display: flex; flex: none; border-top: 1px solid #cbd0d6; background: #f3f4f6; }
nav { display: flex; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
.zoom { display: flex; flex: none; border-left: 1px solid #cbd0d6; }
.zoom label { padding: 9px 11px; }
.zoom label:last-child { border-right: 0; }
label { flex: none; padding: 9px 16px; border-right: 1px solid #d9dde2; box-shadow: inset 0 -3px var(--pestana, transparent); font: 12px/1.2 system-ui, sans-serif; color: #475569; white-space: nowrap; cursor: pointer; }
label:hover { background: #e8ebef; }
${seleccion}
${seleccionZoom}
${estilos.css()}
@media print { html, body { height: auto; } body { display: block; } section { height: auto; overflow: visible; } footer { display: none; } }
</style></head><body>${botones}${botonesZoom}<main>${paneles.join("")}</main><footer><nav aria-label="Hojas del libro">${pestanas}</nav><div class="zoom" role="group" aria-label="Zoom">${zoom}</div></footer></body></html>`;
}

/** Lee las hojas visibles, o solo la primera, con su formato si el archivo lo trae. */
async function leerLibro(bytes: Uint8Array, { soloPrimera = false } = {}) {
  const maxFilas = soloPrimera ? MAX_FILAS_MINIATURA : MAX_FILAS;
  const libro = XLSX.read(bytes, {
    type: "array", sheetRows: maxFilas, cellStyles: true, cellNF: true, cellHTML: false,
    dateNF: "dd/mm/yyyy",
  });
  const visibles = libro.SheetNames
    .filter((nombre) => !libro.Workbook?.Sheets?.find((s) => s.name === nombre)?.Hidden)
    // Una hoja de gráfico no tiene celdas.
    .filter((nombre) => libro.Sheets[nombre]?.["!type"] !== "chart");
  const hojas = (soloPrimera ? visibles.slice(0, 1) : visibles).map((nombre) => hojaVacia(nombre, libro.Sheets[nombre]));

  let formatos: FormatoCelda[] = [];
  // Los .xlsx y .ods son ZIP ("PK"). Los .xls no, y ya vienen con lo que SheetJS sabe leer.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      formatos = await leerFormatoDelLibro(bytes, hojas, libro.Sheets, maxFilas);
    } catch (err) {
      console.warn("vista-xlsx: se muestra la hoja sin su formato:", err);
    }
  }
  return { hojas, formatos };
}

/** Los valores de un CSV salen tal como están escritos en el archivo. */
function leerCsv(texto: string, filas: number) {
  const libro = XLSX.read(texto, { type: "string", raw: true, sheetRows: filas });
  return hojaVacia("Datos", libro.Sheets[libro.SheetNames[0]] ?? {});
}

function cuerpoMiniatura(hoja: Hoja, formatos: FormatoCelda[], marco: Marco) {
  const estilos = new HojaDeEstilos();
  const { html: tabla } = tablaDeHoja(hoja, formatos, estilos, MAX_HTML, marco);
  return `<style>${estilosDeTabla(formatos)}\n${estilos.css()}</style>${tabla}`;
}

/** Página del visor para un libro de Excel u OpenDocument. */
export async function paginaHtmlLibro(bytes: Uint8Array, { titulo }: { titulo: string }): Promise<string> {
  const { hojas, formatos } = await leerLibro(bytes);
  return paginaDeHojas(titulo, hojas, formatos);
}

/** Página del visor para un CSV. */
export function paginaHtmlCsv(texto: string, { titulo }: { titulo: string }): string {
  return paginaDeHojas(titulo, [leerCsv(texto, MAX_FILAS)], []);
}

/** Fragmento con el comienzo de la primera hoja visible, para las miniaturas de `/biblioteca`. */
export async function cuerpoMiniaturaLibro(bytes: Uint8Array, marco: Marco): Promise<string> {
  const { hojas, formatos } = await leerLibro(bytes, { soloPrimera: true });
  return cuerpoMiniatura(hojas[0] ?? hojaVacia("", {}), formatos, marco);
}

export function cuerpoMiniaturaCsv(texto: string, marco: Marco): string {
  return cuerpoMiniatura(leerCsv(texto, MAX_FILAS_MINIATURA), [], marco);
}
