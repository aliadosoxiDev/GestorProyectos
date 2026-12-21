import "server-only";
import path from "node:path";
import type JSZip from "jszip";
import { decodificarXml } from "./xml";

/**
 * Lectura estructural de paquetes OpenXML (.docx): árbol XML ligero, relaciones
 * e imágenes incrustadas, paleta y fuentes del tema, cascada de estilos
 * (`styles.xml`) y listas numeradas o con viñetas (`numbering.xml`).
 */

export type ElementoXml = {
  tipo: "elemento";
  nombre: string;
  local: string;
  atributos: Record<string, string>;
  hijos: NodoXml[];
};

export type TextoXml = {
  tipo: "texto";
  valor: string;
};

export type NodoXml = ElementoXml | TextoXml;

export const nombreLocal = (etiqueta: string) => {
  const i = etiqueta.indexOf(":");
  return i >= 0 ? etiqueta.slice(i + 1) : etiqueta;
};

const ETIQUETAS_TEXTO = new Set(["t", "instrText", "delText"]);

function leerAtributos(crudo: string): Record<string, string> {
  const mapa: Record<string, string> = {};
  const patron = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = patron.exec(crudo))) {
    const valor = decodificarXml(m[2] ?? m[3] ?? "");
    mapa[m[1]] = valor;
    const local = nombreLocal(m[1]);
    if (!(local in mapa)) mapa[local] = valor;
  }
  return mapa;
}

/** Convierte un documento XML de Word en un árbol de elementos sin dependencias externas. */
export function parsearXml(xml: string): ElementoXml {
  const limpio = xml.replace(/^\uFEFF/, "");
  const raiz: ElementoXml = { tipo: "elemento", nombre: "#raiz", local: "#raiz", atributos: {}, hijos: [] };
  const pila: ElementoXml[] = [raiz];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)([^>]*?)(\/?)>/g;

  let cursor = 0;
  let m: RegExpExecArray | null;

  const agregarTexto = (tramo: string) => {
    if (!tramo) return;
    const padre = pila[pila.length - 1];
    if (!ETIQUETAS_TEXTO.has(padre.local) && !tramo.trim()) return;
    padre.hijos.push({ tipo: "texto", valor: decodificarXml(tramo) });
  };

  while ((m = token.exec(limpio))) {
    if (m.index > cursor) agregarTexto(limpio.slice(cursor, m.index));
    cursor = m.index + m[0].length;

    if (m[1] !== undefined) {
      pila[pila.length - 1].hijos.push({ tipo: "texto", valor: m[1] });
    } else if (m[2] !== undefined) {
      const cierre = nombreLocal(m[2]);
      for (let i = pila.length - 1; i > 0; i--) {
        if (pila[i].local === cierre) {
          pila.length = i;
          break;
        }
      }
    } else if (m[3] !== undefined) {
      const elem: ElementoXml = {
        tipo: "elemento",
        nombre: m[3],
        local: nombreLocal(m[3]),
        atributos: leerAtributos(m[4] ?? ""),
        hijos: [],
      };
      pila[pila.length - 1].hijos.push(elem);
      if (m[5] !== "/") pila.push(elem);
    }
  }
  if (cursor < limpio.length) agregarTexto(limpio.slice(cursor));
  return raiz.hijos.find(esElemento) ?? raiz;
}

export const esElemento = (n: NodoXml): n is ElementoXml => n.tipo === "elemento";

export const attr = (el: ElementoXml | undefined, clave: string): string | undefined =>
  el?.atributos[clave] ?? el?.atributos[nombreLocal(clave)];

export const hijo = (el: ElementoXml | undefined, local: string): ElementoXml | undefined =>
  el?.hijos.find((h): h is ElementoXml => h.tipo === "elemento" && h.local === local);

export const hijos = (el: ElementoXml | undefined, local: string): ElementoXml[] =>
  el ? el.hijos.filter((h): h is ElementoXml => h.tipo === "elemento" && h.local === local) : [];

export function buscarPrimero(el: ElementoXml | undefined, local: string): ElementoXml | undefined {
  if (!el) return undefined;
  for (const h of el.hijos) {
    if (h.tipo !== "elemento") continue;
    if (h.local === local) return h;
    const dentro = buscarPrimero(h, local);
    if (dentro) return dentro;
  }
  return undefined;
}

export function buscarTodos(el: ElementoXml | undefined, local: string, salida: ElementoXml[] = []): ElementoXml[] {
  if (!el) return salida;
  for (const h of el.hijos) {
    if (h.tipo !== "elemento") continue;
    if (h.local === local) salida.push(h);
    buscarTodos(h, local, salida);
  }
  return salida;
}

export function textoPlano(el: ElementoXml | undefined): string {
  if (!el) return "";
  let out = "";
  for (const h of el.hijos) {
    out += h.tipo === "texto" ? h.valor : textoPlano(h);
  }
  return out;
}

/** En OOXML `<w:b/>` activa y `<w:b w:val="0"/>` o `false` desactiva. */
export function booleanoXml(el: ElementoXml | undefined): boolean | undefined {
  if (!el) return undefined;
  const v = attr(el, "val")?.toLowerCase();
  if (v === "0" || v === "false" || v === "off" || v === "none") return false;
  return true;
}

/* -------------------------------------------------------------------------- */
/*                               Tema y colores                               */
/* -------------------------------------------------------------------------- */

export type TemaDocx = {
  colores: Record<string, string>;
  fuenteMayor: string;
  fuenteMenor: string;
};

const TEMA_POR_DEFECTO: TemaDocx = {
  colores: {
    dk1: "000000",
    lt1: "FFFFFF",
    dk2: "1F497D",
    lt2: "EEECE1",
    accent1: "4F81BD",
    accent2: "C0504D",
    accent3: "9BBB59",
    accent4: "8064A2",
    accent5: "4BACC6",
    accent6: "F79646",
    hlink: "0563C1",
    folHlink: "954F72",
    tx1: "000000",
    bg1: "FFFFFF",
    tx2: "1F497D",
    bg2: "EEECE1",
  },
  fuenteMayor: "Calibri Light",
  fuenteMenor: "Calibri",
};

export function leerTema(xml: string | null): TemaDocx {
  if (!xml) return TEMA_POR_DEFECTO;
  const raiz = parsearXml(xml);
  const colores = { ...TEMA_POR_DEFECTO.colores };
  const esquema = buscarPrimero(raiz, "clrScheme");
  if (esquema) {
    for (const nodo of esquema.hijos) {
      if (!esElemento(nodo)) continue;
      const srgb = attr(hijo(nodo, "srgbClr"), "val");
      const sys = attr(hijo(nodo, "sysClr"), "lastClr") ?? attr(hijo(nodo, "sysClr"), "val");
      const hex = limpiarHex(srgb ?? sys);
      if (hex) colores[nodo.local] = hex;
    }
    colores.tx1 = colores.dk1;
    colores.bg1 = colores.lt1;
    colores.tx2 = colores.dk2;
    colores.bg2 = colores.lt2;
  }
  const esquemaFuentes = buscarPrimero(raiz, "fontScheme");
  const mayor = attr(hijo(hijo(esquemaFuentes, "majorFont"), "latin"), "typeface") || TEMA_POR_DEFECTO.fuenteMayor;
  const menor = attr(hijo(hijo(esquemaFuentes, "minorFont"), "latin"), "typeface") || TEMA_POR_DEFECTO.fuenteMenor;
  return { colores, fuenteMayor: mayor, fuenteMenor: menor };
}

export function limpiarHex(valor: string | undefined): string | null {
  if (!valor) return null;
  const limpio = valor.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{6}$/.test(limpio)) return limpio;
  if (/^[0-9A-F]{3}$/.test(limpio)) {
    return limpio
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return null;
}

function modularCanal(canal: number, tintHex?: string, shadeHex?: string): number {
  let c = canal;
  if (shadeHex && /^[0-9A-Fa-f]{2}$/.test(shadeHex)) {
    c = Math.round((c * Number.parseInt(shadeHex, 16)) / 255);
  }
  if (tintHex && /^[0-9A-Fa-f]{2}$/.test(tintHex)) {
    const f = Number.parseInt(tintHex, 16) / 255;
    c = Math.round(c * f + 255 * (1 - f));
  }
  return Math.max(0, Math.min(255, c));
}

export function resolverColorXml(
  el: ElementoXml | undefined,
  tema: TemaDocx,
  atributoHex: "val" | "fill" | "color" = "val",
): string | undefined {
  if (!el) return undefined;
  const directo = limpiarHex(attr(el, atributoHex));
  const claveTema =
    attr(el, atributoHex === "fill" ? "themeFill" : "themeColor") ??
    attr(el, "themeColor");
  const base = directo ?? (claveTema ? tema.colores[claveTema] : undefined);
  if (!base) return undefined;

  const tint = attr(el, atributoHex === "fill" ? "themeFillTint" : "themeTint") ?? attr(el, "themeTint");
  const shade = attr(el, atributoHex === "fill" ? "themeFillShade" : "themeShade") ?? attr(el, "themeShade");
  if (!tint && !shade) return `#${base}`;

  const hex = [0, 2, 4]
    .map((i) => modularCanal(Number.parseInt(base.slice(i, i + 2), 16), tint, shade).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `#${hex}`;
}

/* -------------------------------------------------------------------------- */
/*                                   Estilos                                  */
/* -------------------------------------------------------------------------- */

export type BordeCss = {
  anchoPt: number;
  estilo: "solid" | "dashed" | "dotted" | "double" | "none";
  color: string;
};

export type BordesLados = {
  top?: BordeCss;
  right?: BordeCss;
  bottom?: BordeCss;
  left?: BordeCss;
  insideH?: BordeCss;
  insideV?: BordeCss;
};

export type EstiloCorrida = {
  fuente?: string;
  tamPt?: number;
  negrita?: boolean;
  cursiva?: boolean;
  subrayado?: "solid" | "double" | "dotted" | "dashed" | "wavy" | "none";
  tachado?: boolean;
  color?: string;
  fondo?: string;
  resaltado?: string;
  versalitas?: boolean;
  mayusculas?: boolean;
  posicionVertical?: "superscript" | "subscript" | "baseline";
};

export type EstiloParrafo = {
  alineacion?: "left" | "center" | "right" | "justify";
  antesDxa?: number;
  despuesDxa?: number;
  interlineado?: number;
  interlineadoExactoDxa?: number;
  sangriaIzqDxa?: number;
  sangriaDerDxa?: number;
  primeraLineaDxa?: number;
  colganteDxa?: number;
  fondo?: string;
  bordes?: BordesLados;
  mantenerConSiguiente?: boolean;
  saltoPaginaAntes?: boolean;
  espaciadoContextual?: boolean;
  numId?: string;
  ilvl?: number;
};

export type MargenesCeldaDxa = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

export type EstiloCelda = {
  fondo?: string;
  bordes?: BordesLados;
  margenes?: MargenesCeldaDxa;
  alineacionVertical?: "top" | "middle" | "bottom";
  direccionTexto?: string;
  sinAjuste?: boolean;
};

export type EstiloTabla = {
  bordes?: BordesLados;
  margenesCelda?: MargenesCeldaDxa;
  sangriaIzqDxa?: number;
};

export type CondicionTabla =
  | "firstRow"
  | "lastRow"
  | "firstCol"
  | "lastCol"
  | "band1Horz"
  | "band2Horz"
  | "band1Vert"
  | "band2Vert"
  | "nwCell"
  | "neCell"
  | "swCell"
  | "seCell";

export type BloqueEstiloResuelto = {
  parrafo: EstiloParrafo;
  corrida: EstiloCorrida;
  tabla: EstiloTabla;
  celda: EstiloCelda;
  condicionesTabla: Partial<Record<CondicionTabla, { parrafo: EstiloParrafo; corrida: EstiloCorrida; celda: EstiloCelda }>>;
};

export type CatalogoEstilos = {
  tema: TemaDocx;
  baseCorrida: Required<Pick<EstiloCorrida, "fuente" | "tamPt" | "color">> & EstiloCorrida;
  baseParrafo: EstiloParrafo;
  baseTabla: EstiloTabla;
  resolverEstilo: (styleId: string | undefined, tipo?: string) => BloqueEstiloResuelto;
};

const PALETA_RESALTADO: Record<string, string> = {
  yellow: "#FFF176",
  green: "#A7F3D0",
  cyan: "#A5F3FC",
  magenta: "#F5D0FE",
  blue: "#BFDBFE",
  red: "#FECACA",
  darkBlue: "#1E3A8A",
  darkCyan: "#155E75",
  darkGreen: "#166534",
  darkMagenta: "#86198F",
  darkRed: "#991B1B",
  darkYellow: "#FDE047",
  darkGray: "#CBD5E1",
  lightGray: "#E2E8F0",
  black: "#1E293B",
};

function resolverFuente(rFonts: ElementoXml | undefined, tema: TemaDocx): string | undefined {
  if (!rFonts) return undefined;
  const directa = attr(rFonts, "ascii") ?? attr(rFonts, "hAnsi") ?? attr(rFonts, "cs") ?? attr(rFonts, "eastAsia");
  if (directa?.trim()) return directa.trim();
  const temaAttr = attr(rFonts, "asciiTheme") ?? attr(rFonts, "hAnsiTheme") ?? attr(rFonts, "cstheme");
  if (!temaAttr) return undefined;
  return temaAttr.startsWith("major") ? tema.fuenteMayor : tema.fuenteMenor;
}

export function extraerBorde(el: ElementoXml | undefined, tema: TemaDocx): BordeCss | undefined {
  if (!el) return undefined;
  const val = attr(el, "val")?.toLowerCase();
  if (!val) return undefined;
  if (val === "none" || val === "nil") return { anchoPt: 0, estilo: "none", color: "transparent" };
  const sz = Number.parseFloat(attr(el, "sz") ?? "4");
  const anchoPt = Number.isFinite(sz) && sz > 0 ? Math.min(Math.max(sz / 8, 0.5), 6) : 0.5;
  const estilo: BordeCss["estilo"] =
    val === "double"
      ? "double"
      : val.includes("dot")
        ? "dotted"
        : val.includes("dash")
          ? "dashed"
          : "solid";
  const color = resolverColorXml(el, tema, "color") ?? "#A6A6A6";
  return { anchoPt, estilo, color };
}

export function extraerBordes(contenedor: ElementoXml | undefined, tema: TemaDocx): BordesLados | undefined {
  if (!contenedor) return undefined;
  const lados: BordesLados = {};
  let alguno = false;
  for (const clave of ["top", "right", "bottom", "left", "insideH", "insideV"] as const) {
    const nodo =
      hijo(contenedor, clave) ??
      (clave === "left" ? hijo(contenedor, "start") : clave === "right" ? hijo(contenedor, "end") : undefined);
    const b = extraerBorde(nodo, tema);
    if (b) {
      lados[clave] = b;
      alguno = true;
    }
  }
  return alguno ? lados : undefined;
}

function extraerSombreado(shd: ElementoXml | undefined, tema: TemaDocx): string | undefined {
  if (!shd) return undefined;
  const val = attr(shd, "val")?.toLowerCase();
  if (val === "nil") return undefined;
  const fill = resolverColorXml(shd, tema, "fill");
  if (!fill || fill === "#FFFFFF") return undefined;
  return fill;
}

export function extraerEstiloCorrida(rPr: ElementoXml | undefined, tema: TemaDocx): EstiloCorrida {
  if (!rPr) return {};
  const est: EstiloCorrida = {};
  const fuente = resolverFuente(hijo(rPr, "rFonts"), tema);
  if (fuente) est.fuente = fuente;

  const sz = Number.parseFloat(attr(hijo(rPr, "sz") ?? hijo(rPr, "szCs"), "val") ?? "");
  if (Number.isFinite(sz) && sz > 0) est.tamPt = sz / 2;

  const b = booleanoXml(hijo(rPr, "b"));
  if (b !== undefined) est.negrita = b;

  const i = booleanoXml(hijo(rPr, "i"));
  if (i !== undefined) est.cursiva = i;

  const u = hijo(rPr, "u");
  if (u) {
    const val = attr(u, "val")?.toLowerCase();
    est.subrayado =
      !val || val === "single" || val === "words"
        ? "solid"
        : val === "none"
          ? "none"
          : val === "double"
            ? "double"
            : val.includes("dot")
              ? "dotted"
              : val.includes("dash")
                ? "dashed"
                : val.includes("wave")
                  ? "wavy"
                  : "solid";
  }

  const strike = booleanoXml(hijo(rPr, "strike")) ?? booleanoXml(hijo(rPr, "dstrike"));
  if (strike !== undefined) est.tachado = strike;

  const smallCaps = booleanoXml(hijo(rPr, "smallCaps"));
  if (smallCaps !== undefined) est.versalitas = smallCaps;

  const caps = booleanoXml(hijo(rPr, "caps"));
  if (caps !== undefined) est.mayusculas = caps;

  const color = resolverColorXml(hijo(rPr, "color"), tema, "val");
  if (color) est.color = color;

  const fondo = extraerSombreado(hijo(rPr, "shd"), tema);
  if (fondo) est.fondo = fondo;

  const hl = attr(hijo(rPr, "highlight"), "val");
  if (hl && hl !== "none") est.resaltado = PALETA_RESALTADO[hl] ?? "#FFF176";

  const va = attr(hijo(rPr, "vertAlign"), "val");
  if (va === "superscript" || va === "subscript" || va === "baseline") est.posicionVertical = va;

  return est;
}

const numDxa = (valor: string | undefined): number | undefined => {
  if (valor === undefined) return undefined;
  const n = Number.parseFloat(valor);
  return Number.isFinite(n) ? n : undefined;
};

export function extraerEstiloParrafo(pPr: ElementoXml | undefined, tema: TemaDocx): EstiloParrafo {
  if (!pPr) return {};
  const est: EstiloParrafo = {};

  const jc = attr(hijo(pPr, "jc"), "val")?.toLowerCase();
  if (jc === "center") est.alineacion = "center";
  else if (jc === "right" || jc === "end") est.alineacion = "right";
  else if (jc === "both" || jc === "distribute" || jc === "thaiDistribute") est.alineacion = "justify";
  else if (jc === "left" || jc === "start") est.alineacion = "left";

  const sp = hijo(pPr, "spacing");
  if (sp) {
    const before = numDxa(attr(sp, "before"));
    const after = numDxa(attr(sp, "after"));
    if (before !== undefined) est.antesDxa = Math.max(0, before);
    else if (booleanoXml( { tipo: "elemento", nombre: "x", local: "x", atributos: { val: attr(sp, "beforeAutospacing") ?? "0" }, hijos: [] })) {
      est.antesDxa = 100;
    }
    if (after !== undefined) est.despuesDxa = Math.max(0, after);
    else if (booleanoXml({ tipo: "elemento", nombre: "x", local: "x", atributos: { val: attr(sp, "afterAutospacing") ?? "0" }, hijos: [] })) {
      est.despuesDxa = 100;
    }
    const line = numDxa(attr(sp, "line"));
    const rule = attr(sp, "lineRule")?.toLowerCase() ?? "auto";
    if (line !== undefined && line > 0) {
      if (rule === "auto") est.interlineado = Math.min(Math.max(line / 240, 0.85), 3);
      else est.interlineadoExactoDxa = line;
    }
  }

  const ind = hijo(pPr, "ind");
  if (ind) {
    const izq = numDxa(attr(ind, "left") ?? attr(ind, "start"));
    const der = numDxa(attr(ind, "right") ?? attr(ind, "end"));
    const primera = numDxa(attr(ind, "firstLine"));
    const colgante = numDxa(attr(ind, "hanging"));
    if (izq !== undefined) est.sangriaIzqDxa = izq;
    if (der !== undefined) est.sangriaDerDxa = der;
    if (primera !== undefined) est.primeraLineaDxa = primera;
    if (colgante !== undefined) est.colganteDxa = colgante;
  }

  const fondo = extraerSombreado(hijo(pPr, "shd"), tema);
  if (fondo) est.fondo = fondo;

  const bordes = extraerBordes(hijo(pPr, "pBdr"), tema);
  if (bordes) est.bordes = bordes;

  const keepNext = booleanoXml(hijo(pPr, "keepNext"));
  if (keepNext !== undefined) est.mantenerConSiguiente = keepNext;

  const pbBefore = booleanoXml(hijo(pPr, "pageBreakBefore"));
  if (pbBefore !== undefined) est.saltoPaginaAntes = pbBefore;

  const ctx = booleanoXml(hijo(pPr, "contextualSpacing"));
  if (ctx !== undefined) est.espaciadoContextual = ctx;

  const numPr = hijo(pPr, "numPr");
  if (numPr) {
    const numId = attr(hijo(numPr, "numId"), "val");
    const ilvl = Number.parseInt(attr(hijo(numPr, "ilvl"), "val") ?? "0", 10);
    if (numId) {
      est.numId = numId;
      est.ilvl = Number.isFinite(ilvl) ? ilvl : 0;
    }
  }

  return est;
}

export function extraerMargenesCelda(contenedor: ElementoXml | undefined): MargenesCeldaDxa | undefined {
  if (!contenedor) return undefined;
  const m: MargenesCeldaDxa = {};
  let alguno = false;
  for (const clave of ["top", "right", "bottom", "left"] as const) {
    const nodo =
      hijo(contenedor, clave) ??
      (clave === "left" ? hijo(contenedor, "start") : clave === "right" ? hijo(contenedor, "end") : undefined);
    if (!nodo) continue;
    const tipo = attr(nodo, "type")?.toLowerCase();
    if (tipo === "nil") {
      m[clave] = 0;
      alguno = true;
      continue;
    }
    const w = numDxa(attr(nodo, "w"));
    if (w !== undefined) {
      m[clave] = Math.max(0, w);
      alguno = true;
    }
  }
  return alguno ? m : undefined;
}

export function extraerEstiloCelda(tcPr: ElementoXml | undefined, tema: TemaDocx): EstiloCelda {
  if (!tcPr) return {};
  const est: EstiloCelda = {};
  const fondo = extraerSombreado(hijo(tcPr, "shd"), tema);
  if (fondo) est.fondo = fondo;
  const bordes = extraerBordes(hijo(tcPr, "tcBorders"), tema);
  if (bordes) est.bordes = bordes;
  const margenes = extraerMargenesCelda(hijo(tcPr, "tcMar"));
  if (margenes) est.margenes = margenes;
  const va = attr(hijo(tcPr, "vAlign"), "val")?.toLowerCase();
  if (va === "center") est.alineacionVertical = "middle";
  else if (va === "bottom") est.alineacionVertical = "bottom";
  else if (va === "top") est.alineacionVertical = "top";
  const dir = attr(hijo(tcPr, "textDirection"), "val");
  if (dir) est.direccionTexto = dir;
  if (booleanoXml(hijo(tcPr, "noWrap"))) est.sinAjuste = true;
  return est;
}

export function extraerEstiloTabla(tblPr: ElementoXml | undefined, tema: TemaDocx): EstiloTabla {
  if (!tblPr) return {};
  const est: EstiloTabla = {};
  const bordes = extraerBordes(hijo(tblPr, "tblBorders"), tema);
  if (bordes) est.bordes = bordes;
  const margenesCelda = extraerMargenesCelda(hijo(tblPr, "tblCellMar"));
  if (margenesCelda) est.margenesCelda = margenesCelda;
  const ind = numDxa(attr(hijo(tblPr, "tblInd"), "w"));
  if (ind !== undefined) est.sangriaIzqDxa = ind;
  return est;
}

export const combinarBordes = (a?: BordesLados, b?: BordesLados): BordesLados | undefined =>
  a || b ? { ...a, ...b } : undefined;

export const combinarMargenes = (a?: MargenesCeldaDxa, b?: MargenesCeldaDxa): MargenesCeldaDxa | undefined =>
  a || b ? { ...a, ...b } : undefined;

export const combinarCorrida = (base: EstiloCorrida, encima: EstiloCorrida): EstiloCorrida => ({ ...base, ...encima });

export const combinarParrafo = (base: EstiloParrafo, encima: EstiloParrafo): EstiloParrafo => ({
  ...base,
  ...encima,
  bordes: combinarBordes(base.bordes, encima.bordes),
});

export const combinarCelda = (base: EstiloCelda, encima: EstiloCelda): EstiloCelda => ({
  ...base,
  ...encima,
  bordes: combinarBordes(base.bordes, encima.bordes),
  margenes: combinarMargenes(base.margenes, encima.margenes),
});

export const combinarTabla = (base: EstiloTabla, encima: EstiloTabla): EstiloTabla => ({
  ...base,
  ...encima,
  bordes: combinarBordes(base.bordes, encima.bordes),
  margenesCelda: combinarMargenes(base.margenesCelda, encima.margenesCelda),
});

export function leerEstilos(xml: string | null, tema: TemaDocx): CatalogoEstilos {
  const raiz = xml ? parsearXml(xml) : null;
  const docDefaults = hijo(raiz ?? undefined, "docDefaults");
  const rDef = extraerEstiloCorrida(hijo(hijo(docDefaults, "rPrDefault"), "rPr"), tema);
  const pDef = extraerEstiloParrafo(hijo(hijo(docDefaults, "pPrDefault"), "pPr"), tema);

  const crudos = new Map<string, ElementoXml>();
  const porDefectoTipo = new Map<string, string>();
  for (const st of hijos(raiz ?? undefined, "style")) {
    const id = attr(st, "styleId");
    if (!id) continue;
    crudos.set(id, st);
    const tipo = attr(st, "type") ?? "paragraph";
    if (attr(st, "default") === "1" || attr(st, "default") === "true") {
      porDefectoTipo.set(tipo, id);
    }
  }

  const cache = new Map<string, BloqueEstiloResuelto>();
  const vacio = (): BloqueEstiloResuelto => ({
    parrafo: {},
    corrida: {},
    tabla: {},
    celda: {},
    condicionesTabla: {},
  });

  const resolverId = (id: string, visitados: Set<string>): BloqueEstiloResuelto => {
    const previo = cache.get(id);
    if (previo) return previo;
    const nodo = crudos.get(id);
    if (!nodo || visitados.has(id)) return vacio();
    visitados.add(id);

    const padreId = attr(hijo(nodo, "basedOn"), "val");
    const padre = padreId ? resolverId(padreId, visitados) : vacio();

    const condicionesTabla: BloqueEstiloResuelto["condicionesTabla"] = { ...padre.condicionesTabla };
    for (const cond of hijos(nodo, "tblStylePr")) {
      const tipo = attr(cond, "type") as CondicionTabla | undefined;
      if (!tipo) continue;
      const ant = condicionesTabla[tipo];
      condicionesTabla[tipo] = {
        parrafo: combinarParrafo(ant?.parrafo ?? {}, extraerEstiloParrafo(hijo(cond, "pPr"), tema)),
        corrida: combinarCorrida(ant?.corrida ?? {}, extraerEstiloCorrida(hijo(cond, "rPr"), tema)),
        celda: combinarCelda(ant?.celda ?? {}, extraerEstiloCelda(hijo(cond, "tcPr"), tema)),
      };
    }

    const resuelto: BloqueEstiloResuelto = {
      parrafo: combinarParrafo(padre.parrafo, extraerEstiloParrafo(hijo(nodo, "pPr"), tema)),
      corrida: combinarCorrida(padre.corrida, extraerEstiloCorrida(hijo(nodo, "rPr"), tema)),
      tabla: combinarTabla(padre.tabla, extraerEstiloTabla(hijo(nodo, "tblPr"), tema)),
      celda: combinarCelda(padre.celda, extraerEstiloCelda(hijo(nodo, "tcPr"), tema)),
      condicionesTabla,
    };
    cache.set(id, resuelto);
    return resuelto;
  };

  const idParrafoDef = porDefectoTipo.get("paragraph");
  const estiloParrafoDef = idParrafoDef ? resolverId(idParrafoDef, new Set()) : vacio();
  const idTablaDef = porDefectoTipo.get("table");
  const estiloTablaDef = idTablaDef ? resolverId(idTablaDef, new Set()).tabla : {};

  const baseCorrida = {
    fuente: tema.fuenteMenor,
    tamPt: 11,
    color: "#111827",
    ...rDef,
    ...estiloParrafoDef.corrida,
  };
  const baseParrafo = combinarParrafo(
    { antesDxa: 0, despuesDxa: 0, interlineado: 1 },
    combinarParrafo(pDef, estiloParrafoDef.parrafo),
  );
  const baseTabla = combinarTabla({ margenesCelda: { top: 0, right: 108, bottom: 0, left: 108 } }, estiloTablaDef);

  return {
    tema,
    baseCorrida,
    baseParrafo,
    baseTabla,
    resolverEstilo: (styleId, tipo) => {
      const id = styleId ?? (tipo ? porDefectoTipo.get(tipo) : undefined);
      return id ? resolverId(id, new Set()) : vacio();
    },
  };
}

/* -------------------------------------------------------------------------- */
/*                                 Numeración                                 */
/* -------------------------------------------------------------------------- */

type NivelLista = {
  inicio: number;
  formato: string;
  plantilla: string;
  parrafo: EstiloParrafo;
  corrida: EstiloCorrida;
};

export type NumeradorDocx = {
  siguiente: (numId: string, ilvl: number) => { texto: string; parrafo: EstiloParrafo; corrida: EstiloCorrida } | null;
};

const GLIFOS_VINETA: Record<string, string> = {
  "\uF0B7": "•",
  "\uF0A7": "▪",
  "\uF0D8": "➢",
  "\uF0FC": "✓",
  "\uF076": "❖",
  "\uF0A8": "▫",
  "\u2022": "•",
  o: "◦",
};

function limpiarVineta(texto: string): string {
  const limpio = [...texto]
    .map((c) => {
      if (GLIFOS_VINETA[c]) return GLIFOS_VINETA[c];
      const cp = c.codePointAt(0) ?? 0;
      if (cp >= 0xe000 && cp <= 0xf8ff) return "•";
      return c;
    })
    .join("")
    .trim();
  return limpio || "•";
}

function aRomano(n: number): string {
  const pares: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let resto = Math.max(1, Math.min(n, 3999));
  let res = "";
  for (const [val, sim] of pares) {
    while (resto >= val) {
      res += sim;
      resto -= val;
    }
  }
  return res;
}

function aLetras(n: number): string {
  let x = Math.max(1, n);
  let s = "";
  while (x > 0) {
    x--;
    s = String.fromCharCode(97 + (x % 26)) + s;
    x = Math.floor(x / 26);
  }
  return s;
}

function formatearNumero(n: number, formato: string): string {
  switch (formato) {
    case "lowerLetter":
      return aLetras(n);
    case "upperLetter":
      return aLetras(n).toUpperCase();
    case "lowerRoman":
      return aRomano(n).toLowerCase();
    case "upperRoman":
      return aRomano(n);
    case "decimalZero":
      return n < 10 ? `0${n}` : String(n);
    case "none":
      return "";
    default:
      return String(n);
  }
}

export function crearNumerador(xml: string | null, tema: TemaDocx): NumeradorDocx {
  if (!xml) return { siguiente: () => null };
  const raiz = parsearXml(xml);

  const abstractos = new Map<string, Map<number, NivelLista>>();
  const leerNivel = (lvl: ElementoXml): NivelLista => ({
    inicio: Number.parseInt(attr(hijo(lvl, "start"), "val") ?? "1", 10) || 1,
    formato: attr(hijo(lvl, "numFmt"), "val") ?? "decimal",
    plantilla: attr(hijo(lvl, "lvlText"), "val") ?? "%1.",
    parrafo: extraerEstiloParrafo(hijo(lvl, "pPr"), tema),
    corrida: extraerEstiloCorrida(hijo(lvl, "rPr"), tema),
  });

  for (const abs of hijos(raiz, "abstractNum")) {
    const id = attr(abs, "abstractNumId");
    if (!id) continue;
    const niveles = new Map<number, NivelLista>();
    for (const lvl of hijos(abs, "lvl")) {
      const i = Number.parseInt(attr(lvl, "ilvl") ?? "0", 10);
      if (Number.isFinite(i)) niveles.set(i, leerNivel(lvl));
    }
    abstractos.set(id, niveles);
  }

  const instancias = new Map<string, Map<number, NivelLista>>();
  for (const num of hijos(raiz, "num")) {
    const id = attr(num, "numId");
    const absId = attr(hijo(num, "abstractNumId"), "val");
    if (!id || !absId) continue;
    const base = abstractos.get(absId);
    const copia = new Map<number, NivelLista>(base ? [...base.entries()].map(([k, v]) => [k, { ...v }]) : []);
    for (const ov of hijos(num, "lvlOverride")) {
      const i = Number.parseInt(attr(ov, "ilvl") ?? "0", 10);
      if (!Number.isFinite(i)) continue;
      const lvlOv = hijo(ov, "lvl");
      if (lvlOv) {
        copia.set(i, leerNivel(lvlOv));
      } else {
        const startOv = Number.parseInt(attr(hijo(ov, "startOverride"), "val") ?? "", 10);
        const actual = copia.get(i);
        if (actual && Number.isFinite(startOv)) copia.set(i, { ...actual, inicio: startOv });
      }
    }
    instancias.set(id, copia);
  }

  const contadores = new Map<string, number[]>();

  return {
    siguiente(numId, ilvl) {
      if (numId === "0") return null;
      const niveles = instancias.get(numId);
      const nivel = niveles?.get(ilvl);
      if (!nivel) return null;

      let estado = contadores.get(numId);
      if (!estado) {
        estado = Array.from({ length: 9 }, (_, idx) => (niveles?.get(idx)?.inicio ?? 1) - 1);
        contadores.set(numId, estado);
      }

      const idx = Math.max(0, Math.min(8, ilvl));
      estado[idx] = (estado[idx] ?? nivel.inicio - 1) + 1;
      for (let k = idx + 1; k < 9; k++) {
        estado[k] = (niveles?.get(k)?.inicio ?? 1) - 1;
      }

      if (nivel.formato === "bullet") {
        return {
          texto: limpiarVineta(nivel.plantilla),
          parrafo: nivel.parrafo,
          corrida: { ...nivel.corrida, fuente: undefined },
        };
      }
      if (nivel.formato === "none") {
        return { texto: "", parrafo: nivel.parrafo, corrida: nivel.corrida };
      }

      const texto = nivel.plantilla.replace(/%([1-9])/g, (_, d: string) => {
        const pos = Number(d) - 1;
        const n = Math.max(1, estado[pos] || (niveles?.get(pos)?.inicio ?? 1));
        return formatearNumero(n, niveles?.get(pos)?.formato ?? "decimal");
      });
      return { texto, parrafo: nivel.parrafo, corrida: nivel.corrida };
    },
  };
}

/* -------------------------------------------------------------------------- */
/*                           Relaciones e imágenes                            */
/* -------------------------------------------------------------------------- */

export type RelacionDocx = {
  id: string;
  tipo: string;
  destino: string;
  externa: boolean;
};

const MIME_IMAGEN: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
};

export function rutaRelacionada(rutaParte: string, destino: string): string {
  if (destino.startsWith("/")) return destino.replace(/^\/+/, "");
  const carpeta = path.posix.dirname(rutaParte);
  return path.posix.normalize(carpeta === "." ? destino : `${carpeta}/${destino}`);
}

export async function leerRelaciones(zip: JSZip, rutaParte: string): Promise<Map<string, RelacionDocx>> {
  const carpeta = path.posix.dirname(rutaParte);
  const base = path.posix.basename(rutaParte);
  const rutaRels = carpeta === "." ? `_rels/${base}.rels` : `${carpeta}/_rels/${base}.rels`;
  const archivo = zip.file(rutaRels);
  const mapa = new Map<string, RelacionDocx>();
  if (!archivo) return mapa;

  const raiz = parsearXml(await archivo.async("string"));
  for (const rel of hijos(raiz, "Relationship")) {
    const id = attr(rel, "Id");
    const destino = attr(rel, "Target");
    if (!id || !destino) continue;
    const externa = attr(rel, "TargetMode")?.toLowerCase() === "external";
    mapa.set(id, {
      id,
      tipo: attr(rel, "Type") ?? "",
      destino: externa ? destino : rutaRelacionada(rutaParte, destino),
      externa,
    });
  }
  return mapa;
}

export type PresupuestoImagenes = {
  maxImagenes: number;
  maxBytesPorImagen: number;
  maxBytesTotales: number;
  usadas: number;
  bytesUsados: number;
  cache: Map<string, string | null>;
};

export async function cargarImagenDataUri(
  zip: JSZip,
  rutaZip: string,
  presupuesto: PresupuestoImagenes,
): Promise<string | null> {
  if (presupuesto.cache.has(rutaZip)) return presupuesto.cache.get(rutaZip) ?? null;
  if (presupuesto.usadas >= presupuesto.maxImagenes) {
    presupuesto.cache.set(rutaZip, null);
    return null;
  }
  const ext = path.posix.extname(rutaZip).toLowerCase();
  const mime = MIME_IMAGEN[ext];
  const entrada = mime ? zip.file(rutaZip) : null;
  if (!mime || !entrada) {
    presupuesto.cache.set(rutaZip, null);
    return null;
  }
  const bytes = await entrada.async("uint8array");
  if (
    bytes.byteLength === 0 ||
    bytes.byteLength > presupuesto.maxBytesPorImagen ||
    presupuesto.bytesUsados + bytes.byteLength > presupuesto.maxBytesTotales
  ) {
    presupuesto.cache.set(rutaZip, null);
    return null;
  }
  presupuesto.usadas++;
  presupuesto.bytesUsados += bytes.byteLength;
  const uri = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  presupuesto.cache.set(rutaZip, uri);
  return uri;
}
