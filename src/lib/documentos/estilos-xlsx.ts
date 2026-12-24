import "server-only";
import { attr, booleanoXml, esElemento, hijo, hijos, limpiarHex, parsearXml, type ElementoXml, type TemaDocx } from "./ooxml";
import { pilaFuenteCss } from "./vista-docx";

/**
 * Formato de celdas de Excel (`xl/styles.xml`) traducido a CSS: fuentes,
 * rellenos, bordes y alineación, con los colores del tema y su tinte.
 */

export type LadoCelda = "top" | "right" | "bottom" | "left";

export type FormatoCelda = {
  /** Declaraciones CSS de la fuente, sin color de fondo. */
  fuente: string;
  tamPx: number;
  fondo?: string;
  bordes: Partial<Record<LadoCelda, string>>;
  horizontal?: string;
  vertical?: string;
  ajustar: boolean;
  sangria: number;
  rotacion: number;
};

/** Orden de los colores del tema en Excel: el fondo va antes que el texto. */
const COLORES_TEMA = [
  "lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink",
];

const BASICOS = ["000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF"];
/** Paleta fija de 64 colores de los libros antiguos. Los 8 primeros se repiten. */
const PALETA = [
  ...BASICOS,
  ...BASICOS,
  ..."800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF".split(" "),
  ..."000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99".split(" "),
  ..."3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333".split(" "),
];

/** Aclara u oscurece como Excel: el tinte mueve la luminosidad y conserva el tono. */
export function aplicarTinte(hex: string, tinte: number): string {
  if (!tinte) return hex;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const croma = max - min;
  const luz = (max + min) / 2;
  const saturacion = croma === 0 ? 0 : croma / (1 - Math.abs(2 * luz - 1));
  let tono = 0;
  if (croma > 0) {
    if (max === r) tono = ((g - b) / croma + 6) % 6;
    else if (max === g) tono = (b - r) / croma + 2;
    else tono = (r - g) / croma + 4;
  }
  const nueva = Math.min(1, Math.max(0, tinte < 0 ? luz * (1 + tinte) : luz + (1 - luz) * tinte));
  const a = saturacion * Math.min(nueva, 1 - nueva);
  return [0, 8, 4]
    .map((n) => {
      const k = (n + tono * 2) % 12;
      const canal = nueva - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(canal * 255).toString(16).padStart(2, "0");
    })
    .join("")
    .toUpperCase();
}

export function colorExcel(el: ElementoXml | undefined, tema: TemaDocx): string | undefined {
  if (!el) return undefined;
  const rgb = attr(el, "rgb");
  const indice = attr(el, "indexed");
  const delTema = attr(el, "theme");
  const base =
    limpiarHex(rgb?.slice(-6)) ??
    (delTema !== undefined ? tema.colores[COLORES_TEMA[Number(delTema)]] : undefined) ??
    (indice !== undefined ? PALETA[Number(indice)] : undefined);
  return base ? `#${aplicarTinte(base, Number(attr(el, "tint")) || 0)}` : undefined;
}

/** CSS de una fuente de `styles.xml` (`font`) o de un tramo de texto enriquecido (`rPr`). */
export function fuenteCss(el: ElementoXml | undefined, tema: TemaDocx): { css: string; tamPx?: number } {
  if (!el) return { css: "" };
  const reglas: string[] = [];
  const nombre = attr(hijo(el, "name") ?? hijo(el, "rFont"), "val");
  if (nombre) {
    reglas.push(`font-family:${pilaFuenteCss(nombre)}`);
    // Sin Calibri instalada, la fuente de respaldo es más ancha y el texto no cabría en su columna.
    reglas.push(`font-size-adjust:${/^(calibri|carlito)/i.test(nombre) ? "0.466" : "none"}`);
  }
  const pt = Number(attr(hijo(el, "sz"), "val"));
  const tamPx = pt > 0 ? Number(((pt * 4) / 3).toFixed(2)) : undefined;
  if (tamPx) reglas.push(`font-size:${tamPx}px`);
  if (booleanoXml(hijo(el, "b"))) reglas.push("font-weight:700");
  if (booleanoXml(hijo(el, "i"))) reglas.push("font-style:italic");
  const subrayado = hijo(el, "u");
  const lineas = [
    subrayado && attr(subrayado, "val") !== "none" ? "underline" : "",
    booleanoXml(hijo(el, "strike")) ? "line-through" : "",
  ].filter(Boolean);
  if (lineas.length) reglas.push(`text-decoration:${lineas.join(" ")}`);
  const color = colorExcel(hijo(el, "color"), tema);
  if (color) reglas.push(`color:${color}`);
  const posicion = attr(hijo(el, "vertAlign"), "val");
  if (posicion === "superscript") reglas.push("vertical-align:super");
  if (posicion === "subscript") reglas.push("vertical-align:sub");
  return { css: reglas.join(";"), tamPx };
}

function fondoDe(el: ElementoXml | undefined, tema: TemaDocx): string | undefined {
  const patron = hijo(el, "patternFill");
  if (!patron) return colorExcel(hijo(hijo(hijo(el, "gradientFill"), "stop"), "color"), tema);
  const tipo = attr(patron, "patternType");
  if (!tipo || tipo === "none") return undefined;
  if (tipo === "gray125") return "#F0F0F0";
  const frente = colorExcel(hijo(patron, "fgColor"), tema);
  const atras = colorExcel(hijo(patron, "bgColor"), tema);
  return tipo === "solid" ? (frente ?? atras) : (atras ?? frente);
}

function bordeDe(el: ElementoXml | undefined, tema: TemaDocx): string | undefined {
  const estilo = attr(el, "style");
  if (!estilo || estilo === "none") return undefined;
  const trazo = estilo === "double" ? "double" : /dash/i.test(estilo) ? "dashed" : /^(dotted|hair)$/.test(estilo) ? "dotted" : "solid";
  const ancho = estilo === "thick" || estilo === "double" ? 3 : /^medium/.test(estilo) ? 2 : 1;
  return `${ancho}px ${trazo} ${colorExcel(hijo(el, "color"), tema) ?? "#000000"}`;
}

/** Formatos en el orden de `cellXfs`: el atributo `s` de cada celda es su posición aquí. */
export function leerFormatos(xml: string, tema: TemaDocx): FormatoCelda[] {
  const raiz = parsearXml(xml);
  const lista = (nombre: string) => (hijo(raiz, nombre)?.hijos ?? []).filter(esElemento);
  const fuentes = lista("fonts").map((f) => fuenteCss(f, tema));
  const fondos = lista("fills").map((f) => fondoDe(f, tema));
  const bordes = lista("borders").map((b) => {
    const lados: FormatoCelda["bordes"] = {};
    for (const [lado, alterno] of [["top", "top"], ["right", "end"], ["bottom", "bottom"], ["left", "start"]] as const) {
      const css = bordeDe(hijo(b, lado) ?? hijo(b, alterno), tema);
      if (css) lados[lado] = css;
    }
    return lados;
  });

  return hijos(hijo(raiz, "cellXfs"), "xf").map((xf) => {
    const fuente = fuentes[Number(attr(xf, "fontId") ?? 0)];
    const alineacion = hijo(xf, "alignment");
    return {
      fuente: fuente?.css ?? "",
      tamPx: fuente?.tamPx ?? 14.67,
      fondo: fondos[Number(attr(xf, "fillId") ?? 0)],
      bordes: bordes[Number(attr(xf, "borderId") ?? 0)] ?? {},
      horizontal: attr(alineacion, "horizontal"),
      vertical: attr(alineacion, "vertical"),
      ajustar: /^(1|true)$/.test(attr(alineacion, "wrapText") ?? ""),
      sangria: Number(attr(alineacion, "indent")) || 0,
      rotacion: Number(attr(alineacion, "textRotation")) || 0,
    };
  });
}
