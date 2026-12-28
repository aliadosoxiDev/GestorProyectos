import "server-only";
import JSZip from "jszip";
import type { ImagenDocumento } from "@/lib/documentos/imagenes";
import { escaparXml } from "@/lib/documentos/xml";
import { sinRayas } from "@/lib/texto";

/**
 * Arma un Word (.docx) de tamaño carta con el mismo estilo limpio de los
 * certificados: membrete superior con el logo de Aliados Oxi y los de sus
 * socios, pie de página con numeración, recuadro amarillo para notas de
 * revisión, ficha resumen en tabla, secciones con negritas, viñetas, tablas,
 * imágenes y firmas opcionales. Lo que va entre corchetes sale resaltado en
 * amarillo. El color principal y la orientación se pueden cambiar.
 */

const FUENTE = "Arial";
const COLOR_GRIS = "64748B";
const COLOR_PIE = "808080";
const COLOR_NOTA = "FFF2CC";
const COLOR_BORDE = "A6A6A6";

/** Colores por defecto: títulos en negro, gris claro para líneas y gris neutro para encabezados de tabla. */
export const COLOR_PRINCIPAL = "000000";
export const COLOR_SUAVE = "D9D9D9";
export const COLOR_TABLA = "E5E7EB";

/** Lo que dice el membrete a la derecha si Hugo no lo cambia. */
export const MEMBRETE_POR_DEFECTO = { entidad: "ALIADOS OXI", lema: "Obras por Impuestos" };

/** Carta en veinteavos de punto, con márgenes laterales de 2,5 cm (1.418). */
const CARTA = { corto: 12240, largo: 15840 };
const MARGEN = 1418;

export type TablaHugo = {
  columnas: readonly string[];
  filas: readonly (readonly string[])[];
};

export type FichaHugo = {
  dato: string;
  detalle: string;
};

/** Una imagen del expediente dentro de una sección: `nombre` es la clave en los recursos del documento. */
export type ImagenSeccionHugo = {
  nombre: string;
  /** Porcentaje del ancho de la página, de 20 a 100. */
  ancho?: number;
  pie?: string;
};

export type SeccionHugo = {
  encabezado: string;
  texto: string;
  vinetas?: readonly string[];
  tabla?: TablaHugo;
  imagen?: ImagenSeccionHugo;
  /** Párrafos debajo de la imagen y de la tabla: la explicación de una gráfica. */
  textoDespues?: string;
};

export type FirmaHugo = {
  nombre: string;
  cargo: string;
  entidad: string;
};

export type MembreteHugo = {
  /** Nombre en negrita a la derecha del membrete (p. ej. la unión temporal). */
  entidad?: string;
  /** Línea pequeña bajo el nombre. */
  lema?: string;
};

export type DocumentoHugo = {
  titulo: string;
  subtitulo?: string;
  nota?: string;
  ficha?: readonly FichaHugo[];
  secciones: readonly SeccionHugo[];
  firmas?: readonly FirmaHugo[];
  membrete?: MembreteHugo;
  orientacion?: "vertical" | "horizontal";
  /** Color principal en hexadecimal sin #. */
  color?: string;
  /** Color de fondo de las cabeceras de tabla en hexadecimal sin #. Por defecto, gris claro. */
  colorTabla?: string;
  /** Texto del pie a la izquierda. Por defecto, el título. */
  piePagina?: string;
  /** Letra y espacios menores para que quepa en una página. */
  unaPagina?: boolean;
};

/** Las imágenes ya leídas: los logos del membrete, en orden, y las de las secciones por su nombre. */
export type RecursosDocumento = {
  logos: readonly ImagenDocumento[];
  imagenes: ReadonlyMap<string, ImagenDocumento>;
};

export const SIN_RECURSOS: RecursosDocumento = { logos: [], imagenes: new Map() };

/** Mezcla un color con blanco: `cuanto` es la parte de blanco, de 0 a 1. */
function tinte(hex: string, cuanto: number): string {
  return [0, 2, 4]
    .map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16);
      return Math.round(c + (255 - c) * cuanto)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")
    .toUpperCase();
}

/** True si el color hexadecimal es oscuro y necesita texto blanco encima para mantenerse legible. */
export function esColorOscuro(hex: string): boolean {
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

const normalizarHex = (valor?: string) => {
  const limpio = valor?.replace(/^#/, "").toUpperCase();
  return limpio && /^[0-9A-F]{6}$/.test(limpio) ? limpio : null;
};

/** Color principal, color de tablas, orientación y ancho útil de un documento, compartidos por Word y PDF. */
export function estiloDocumento(doc: Pick<DocumentoHugo, "color" | "colorTabla" | "orientacion" | "membrete" | "piePagina" | "titulo">) {
  const color = normalizarHex(doc.color);
  const propio = color && color !== COLOR_PRINCIPAL ? color : null;
  const principal = propio ?? COLOR_PRINCIPAL;
  const tabla = normalizarHex(doc.colorTabla) ?? COLOR_TABLA;
  const horizontal = doc.orientacion === "horizontal";
  const pie = sinRayas(doc.piePagina?.trim() || doc.titulo.trim());
  return {
    principal,
    suave: propio ? tinte(propio, 0.84) : COLOR_SUAVE,
    tabla,
    textoTabla: esColorOscuro(tabla) ? "FFFFFF" : principal,
    horizontal,
    /** Ancho útil en veinteavos de punto. */
    ancho: (horizontal ? CARTA.largo : CARTA.corto) - 2 * MARGEN,
    entidad: sinRayas(doc.membrete?.entidad?.trim() || MEMBRETE_POR_DEFECTO.entidad),
    lema: sinRayas(doc.membrete?.lema?.trim() ?? MEMBRETE_POR_DEFECTO.lema),
    pie: pie.length > 75 ? `${pie.slice(0, 72)}...` : pie,
  };
}

export type EstiloHugo = ReturnType<typeof estiloDocumento>;

type OpcionesTexto = { negrita?: boolean; cursiva?: boolean; tam?: number; color?: string };

/**
 * Separa **negritas** y [marcadores pendientes] para darles formato sin dejar
 * los asteriscos en el Word. Los marcadores se resaltan en amarillo.
 */
export function trozosTexto(texto: string): { texto: string; marcador: boolean; negrita?: true }[] {
  return texto.split(/(\*\*[^*]+\*\*)/).flatMap((parte) => {
    const negrita = /^\*\*[^*]+\*\*$/.test(parte);
    return (negrita ? parte.slice(2, -2) : parte)
      .split(/(\[[^\]]+\])/)
      .filter(Boolean)
      .map((t) => ({ texto: t, marcador: /^\[[^\]]+\]$/.test(t), ...(negrita ? { negrita: true as const } : {}) }));
  });
}

function run(texto: string, { negrita, cursiva, tam, color }: OpcionesTexto = {}, resaltar = false) {
  const props = [
    negrita && "<w:b/><w:bCs/>",
    cursiva && "<w:i/><w:iCs/>",
    color && `<w:color w:val="${color}"/>`,
    tam && `<w:sz w:val="${Math.round(tam * 2)}"/><w:szCs w:val="${Math.round(tam * 2)}"/>`,
    resaltar && '<w:highlight w:val="yellow"/>',
  ]
    .filter(Boolean)
    .join("");
  const partes = texto.split("\n").map((t) => `<w:t xml:space="preserve">${escaparXml(t)}</w:t>`);
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${partes.join("<w:br/>")}</w:r>`;
}

const runs = (texto: string, opciones: OpcionesTexto = {}) =>
  trozosTexto(sinRayas(texto))
    .map((t) => run(t.texto, t.negrita ? { ...opciones, negrita: true } : opciones, t.marcador))
    .join("");

type OpcionesParrafo = {
  alineacion?: "both" | "center" | "left" | "right";
  antes?: number;
  despues?: number;
  sangria?: number;
  colgante?: number;
  mantenerConSiguiente?: boolean;
  bordeInferior?: string;
};

function parrafo(
  contenido: string,
  { alineacion = "both", antes = 0, despues = 120, sangria, colgante, mantenerConSiguiente, bordeInferior }: OpcionesParrafo = {},
) {
  const ind = sangria || colgante ? `<w:ind w:left="${sangria ?? 0}"${colgante ? ` w:hanging="${colgante}"` : ""}/>` : "";
  const borde = bordeInferior
    ? `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="${bordeInferior}"/></w:pBdr>`
    : "";
  return (
    `<w:p><w:pPr>${mantenerConSiguiente ? "<w:keepNext/>" : ""}${borde}` +
    `<w:spacing w:before="${antes}" w:after="${despues}" w:line="264" w:lineRule="auto"/>${ind}<w:jc w:val="${alineacion}"/></w:pPr>` +
    `${contenido}</w:p>`
  );
}

const parrafoTexto = (t: string, opciones: OpcionesTexto & OpcionesParrafo = {}) => parrafo(runs(t, opciones), opciones);

/** Ancho de cada columna según el largo de lo que lleva. Lo usan el Word y el PDF. */
export function anchosColumnas(tabla: TablaHugo, ancho: number): number[] {
  const n = tabla.columnas.length;
  const largo = tabla.columnas.map((c, i) => {
    const celdas = [c, ...tabla.filas.map((f) => f[i] ?? "")];
    const promedio = celdas.reduce((s, x) => s + Math.min(x.length, 80), 0) / celdas.length;
    return Math.max(promedio, 6);
  });
  const total = largo.reduce((s, x) => s + x, 0);
  const minimo = Math.min(1000, Math.floor(ancho / n));
  const crudos = largo.map((l) => Math.max(minimo, Math.round((l / total) * ancho)));
  const exceso = crudos.reduce((s, x) => s + x, 0) - ancho;
  const mayor = crudos.indexOf(Math.max(...crudos));
  crudos[mayor] -= exceso;
  return crudos;
}

const BORDES_TABLA =
  "<w:tblBorders>" +
  ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="${COLOR_BORDE}"/>`)
    .join("") +
  "</w:tblBorders>";

const SIN_BORDES =
  "<w:tblBorders>" +
  ["top", "left", "bottom", "right", "insideH", "insideV"]
    .map((b) => `<w:${b} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`)
    .join("") +
  "</w:tblBorders>";

function celda(contenido: string, ancho: number, { fondo, derecha = false }: { fondo?: string; derecha?: boolean } = {}) {
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ""}</w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="50" w:after="50"/>${derecha ? '<w:jc w:val="right"/>' : ""}</w:pPr>${contenido}</w:p></w:tc>`
  );
}

/** Cifra, porcentaje o código: se alinea a la derecha en tablas. */
const esCifra = (t: string) => /^[$\s]*-?[\d.,]+\s*%?$/.test(t.trim());

/** Una tabla cuya última fila empieza por "Total" se imprime con esa fila en negrita. */
const terminaEnTotal = (t: TablaHugo) => /^total/i.test(t.filas.at(-1)?.[0]?.trim() ?? "");

function tabla(
  t: TablaHugo,
  e: EstiloHugo,
  { tam = 9, ultimaEsTotal = false, primeraColumnaNegrita = false }: { tam?: number; ultimaEsTotal?: boolean; primeraColumnaNegrita?: boolean } = {},
) {
  const anchos = anchosColumnas(t, e.ancho);
  const encabezado =
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>` +
    t.columnas.map((c, i) => celda(runs(c, { negrita: true, tam, color: e.textoTabla }), anchos[i], { fondo: e.tabla })).join("") +
    "</w:tr>";
  const filas = t.filas.map((f, k) => {
    const total = ultimaEsTotal && k === t.filas.length - 1;
    return (
      `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
      t.columnas
        .map((_, i) => {
          const valor = f[i] ?? "";
          const negrita = total || (primeraColumnaNegrita && i === 0);
          return celda(runs(valor, { tam, negrita }), anchos[i], { derecha: i > 0 && esCifra(valor) });
        })
        .join("") +
      "</w:tr>"
    );
  });
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${e.ancho}" w:type="dxa"/><w:jc w:val="center"/>${BORDES_TABLA}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${anchos.map((a) => `<w:gridCol w:w="${a}"/>`).join("")}</w:tblGrid>${encabezado}${filas.join("")}</w:tbl>` +
    parrafo("", { despues: 80 })
  );
}

function recuadroNota(nota: string, e: EstiloHugo) {
  const contenido = run("Nota para revisión. ", { negrita: true, tam: 9, color: e.principal }) + runs(nota, { tam: 9 });
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${e.ancho}" w:type="dxa"/>${BORDES_TABLA}</w:tblPr><w:tblGrid><w:gridCol w:w="${e.ancho}"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(contenido, e.ancho, { fondo: COLOR_NOTA })}</w:tr></w:tbl>` +
    parrafo("", { despues: 120 })
  );
}

const LINEA_FIRMA = "______________________________________";

function firmas(lista: readonly FirmaHugo[], e: EstiloHugo): string {
  const bloque = (f: FirmaHugo, alineacion: "left" | "center") =>
    [
      parrafoTexto(LINEA_FIRMA, { alineacion, despues: 0 }),
      parrafoTexto(f.nombre, { negrita: true, alineacion, despues: 0 }),
      f.cargo.trim() ? parrafoTexto(f.cargo, { alineacion, despues: 0 }) : "",
      f.entidad.trim() ? parrafoTexto(f.entidad, { alineacion, despues: 0 }) : "",
    ].join("");
  const espacio = parrafo("", { despues: 600 });
  if (lista.length === 1) return espacio + bloque(lista[0], "left") + parrafo("", { despues: 180 });
  const ancho = Math.floor(e.ancho / lista.length);
  const celdas = lista
    .map((f) => `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/></w:tcPr>${bloque(f, "center")}</w:tc>`)
    .join("");
  return (
    espacio +
    `<w:tbl><w:tblPr><w:tblW w:w="${e.ancho}" w:type="dxa"/>${SIN_BORDES}<w:tblLayout w:type="fixed"/></w:tblPr>` +
    `<w:tblGrid>${lista.map(() => `<w:gridCol w:w="${ancho}"/>`).join("")}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${celdas}</w:tr></w:tbl>` +
    parrafo("", { despues: 180 })
  );
}

function dividirParrafos(texto: string): string[] {
  return texto
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** EMU por veinteavo de punto (914.400 por pulgada, 1.440 veinteavos por pulgada). */
const EMU = 635;

/** Una imagen en línea. `relacion` es el r:id de la parte que la contiene e `id` es único en todo el documento. */
function dibujo(imagen: ImagenDocumento, relacion: string, id: number, ancho: number, alto: number) {
  const nombre = escaparXml(imagen.nombre);
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${ancho}" cy="${alto}"/><wp:docPr id="${id}" name="${nombre}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${nombre}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relacion}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${ancho}" cy="${alto}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
  );
}

/** Escala la imagen para que quepa en `ancho` × `alto` (EMU) sin deformarla. */
function ajustar(imagen: ImagenDocumento, ancho: number, alto: number): [number, number] {
  const escala = Math.min(ancho / Math.max(imagen.ancho, 1), alto / Math.max(imagen.alto, 1));
  return [Math.round(imagen.ancho * escala), Math.round(imagen.alto * escala)];
}

/** Los nombres de las imágenes de las secciones que están en los recursos, en orden y sin repetir. */
export function imagenesDelCuerpo(doc: DocumentoHugo, recursos: RecursosDocumento): string[] {
  const nombres = doc.secciones.map((s) => s.imagen?.nombre).filter((n): n is string => Boolean(n && recursos.imagenes.has(n)));
  return [...new Set(nombres)];
}

/** Alto máximo de una imagen del cuerpo: media página útil. */
const altoMaximoImagen = (e: EstiloHugo) => Math.round(((e.horizontal ? CARTA.corto : CARTA.largo) - 2900) * 0.55 * EMU);

function figura(seccion: ImagenSeccionHugo, imagen: ImagenDocumento, relacion: string, id: number, e: EstiloHugo) {
  const porcentaje = Math.min(Math.max(seccion.ancho ?? 80, 20), 100) / 100;
  const [ancho, alto] = ajustar(imagen, Math.round(e.ancho * porcentaje * EMU), altoMaximoImagen(e));
  const pieFigura = seccion.pie?.trim();
  return (
    parrafo(dibujo(imagen, relacion, id, ancho, alto), { alineacion: "center", antes: 80, despues: pieFigura ? 40 : 160, mantenerConSiguiente: Boolean(pieFigura) }) +
    (pieFigura ? parrafoTexto(pieFigura, { tam: 8.5, color: COLOR_GRIS, alineacion: "center", despues: 160 }) : "")
  );
}

function cuerpo(doc: DocumentoHugo, e: EstiloHugo, recursos: RecursosDocumento, relaciones: ReadonlyMap<string, string>): string {
  const partes: string[] = [];

  if (doc.nota?.trim()) partes.push(recuadroNota(doc.nota.trim(), e));

  partes.push(
    parrafoTexto(doc.titulo.trim(), {
      negrita: true,
      tam: 13,
      color: e.principal,
      alineacion: "center",
      antes: 40,
      despues: doc.subtitulo?.trim() ? 60 : 200,
      mantenerConSiguiente: true,
    }),
  );

  if (doc.subtitulo?.trim()) {
    partes.push(
      parrafoTexto(doc.subtitulo.trim(), {
        tam: 10,
        color: COLOR_GRIS,
        alineacion: "center",
        antes: 0,
        despues: 200,
      }),
    );
  }

  if (doc.ficha?.length) {
    partes.push(
      tabla({ columnas: ["Dato", "Detalle"], filas: doc.ficha.map((f) => [f.dato, f.detalle]) }, e, { tam: 9, primeraColumnaNegrita: true }),
    );
  }

  let figuras = 0;
  for (const s of doc.secciones) {
    const titulo = s.encabezado.trim();
    if (titulo) {
      partes.push(
        parrafoTexto(titulo, {
          negrita: true,
          tam: 11.5,
          color: e.principal,
          alineacion: "left",
          antes: 220,
          despues: 80,
          mantenerConSiguiente: true,
          bordeInferior: e.suave,
        }),
      );
    }

    for (const p of dividirParrafos(s.texto)) {
      partes.push(parrafoTexto(p));
    }

    if (s.vinetas?.length) {
      for (const v of s.vinetas) {
        partes.push(parrafo(run("•\t", { color: e.principal }) + runs(v), { sangria: 720, colgante: 360, despues: 60 }));
      }
      partes.push(parrafo("", { despues: 40 }));
    }

    const imagen = s.imagen && recursos.imagenes.get(s.imagen.nombre);
    const relacion = s.imagen && relaciones.get(s.imagen.nombre);
    if (s.imagen && imagen && relacion) {
      figuras++;
      partes.push(figura(s.imagen, imagen, relacion, 100 + figuras, e));
    }

    if (s.tabla && s.tabla.columnas.length > 0 && s.tabla.filas.length > 0) {
      partes.push(
        tabla(s.tabla, e, {
          tam: s.tabla.columnas.length > 5 ? 8 : 9,
          ultimaEsTotal: terminaEnTotal(s.tabla),
        }),
      );
    }

    for (const p of dividirParrafos(s.textoDespues ?? "")) partes.push(parrafoTexto(p));
  }

  if (doc.firmas?.length) {
    partes.push(firmas(doc.firmas, e));
  }

  return partes.join("");
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';

const TIPOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="png" ContentType="image/png"/>' +
  '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
  '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
  '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
  "</Types>";

const RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  "</Relationships>";

const TIPO_IMAGEN = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";

function relsDocumento(imagenes: readonly { id: string; archivo: string }[]) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    imagenes.map((i) => `<Relationship Id="${i.id}" Type="${TIPO_IMAGEN}" Target="media/${i.archivo}"/>`).join("") +
    "</Relationships>"
  );
}

const ESTILOS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FUENTE}" w:hAnsi="${FUENTE}" w:eastAsia="${FUENTE}" w:cs="${FUENTE}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="es-CO"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `<w:style w:type="table" w:default="1" w:styleId="TablaNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>` +
  `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  "</w:styles>";

const AJUSTES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}><w:defaultTabStop w:val="360"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

/** Alto de los logos del membrete: 1,35 cm en EMU con uno o dos, 1,1 cm con más. */
const ALTO_LOGO = 486000;
const ALTO_LOGO_VARIOS = 396000;
/** Separación entre logos del membrete, en EMU (0,3 cm). */
const SEPARACION_LOGOS = 108000;

function bordesMembrete(e: EstiloHugo) {
  return (
    "<w:tblBorders>" +
    '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    `<w:bottom w:val="single" w:sz="8" w:space="0" w:color="${e.principal}"/>` +
    '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    "</w:tblBorders>"
  );
}

function bordesPie(e: EstiloHugo) {
  return (
    "<w:tblBorders>" +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="${e.suave}"/>` +
    '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
    "</w:tblBorders>"
  );
}

/** Ancho de la columna de logos del membrete: crece con la cantidad, sin pasar del 62 % de la página. */
const anchoLogos = (logos: number, e: EstiloHugo) => (logos <= 1 ? 3200 : Math.min(Math.round(e.ancho * 0.62), 2700 * logos));

/** Membrete: los logos a la izquierda (Aliados primero) y el nombre y el lema a la derecha. */
function encabezado(logos: readonly ImagenDocumento[], e: EstiloHugo) {
  const izq = anchoLogos(logos.length, e);
  const der = e.ancho - izq;
  const alto = logos.length > 2 ? ALTO_LOGO_VARIOS : ALTO_LOGO;
  const anchoCadaUno = Math.round((izq * EMU - SEPARACION_LOGOS * (logos.length - 1)) / Math.max(logos.length, 1));
  const espacio = `<w:r><w:t xml:space="preserve">  </w:t></w:r>`;
  const contenidoLogos = logos.length
    ? logos.map((logo, i) => dibujo(logo, `rIdLogo${i + 1}`, i + 1, ...ajustar(logo, anchoCadaUno, alto))).join(espacio)
    : run(e.entidad, { negrita: true, tam: 11, color: e.principal });
  const celdaLogo =
    `<w:tc><w:tcPr><w:tcW w:w="${izq}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="left"/></w:pPr>${contenidoLogos}</w:p></w:tc>`;

  const tamEntidad = e.entidad.length > 40 ? 8.5 : 10;
  const celdaTexto =
    `<w:tc><w:tcPr><w:tcW w:w="${der}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20"/><w:jc w:val="right"/></w:pPr>${run(e.entidad, { negrita: true, tam: tamEntidad, color: e.principal })}</w:p>` +
    (e.lema ? `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="right"/></w:pPr>${run(e.lema, { tam: 8.5, color: COLOR_GRIS })}</w:p>` : "") +
    "</w:tc>";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr ${NS}>` +
    `<w:tbl><w:tblPr><w:tblW w:w="${e.ancho}" w:type="dxa"/>${bordesMembrete(e)}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="${izq}"/><w:gridCol w:w="${der}"/></w:tblGrid>` +
    `<w:tr>${celdaLogo}${celdaTexto}</w:tr></w:tbl>` +
    parrafo("", { despues: 120 }) +
    "</w:hdr>"
  );
}

/** Archivo de cada logo dentro del Word. Los institucionales conservan su nombre propio. */
export const archivoDeLogo = (logo: ImagenDocumento, i: number) => {
  if (i === 0 && logo.nombre === "Aliados Oxi") return "aliados.png";
  if (logo.nombre === "Sociedad de Mejoras de Pereira") return "smp.png";
  return `logo${i + 1}.${logo.extension}`;
};

function relsEncabezado(logos: readonly ImagenDocumento[]) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    logos.map((l, i) => `<Relationship Id="rIdLogo${i + 1}" Type="${TIPO_IMAGEN}" Target="media/${archivoDeLogo(l, i)}"/>`).join("") +
    "</Relationships>"
  );
}

function campoWord(nombre: "PAGE" | "NUMPAGES") {
  const props = `<w:rPr><w:color w:val="${COLOR_PIE}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>`;
  return (
    `<w:r>${props}<w:fldChar w:fldCharType="begin"/></w:r>` +
    `<w:r>${props}<w:instrText xml:space="preserve"> ${nombre} </w:instrText></w:r>` +
    `<w:r>${props}<w:fldChar w:fldCharType="separate"/></w:r>` +
    `<w:r>${props}<w:fldChar w:fldCharType="end"/></w:r>`
  );
}

function pie(e: EstiloHugo) {
  const der = 2200;
  const izq = e.ancho - der;
  const estiloPie = { tam: 8, color: COLOR_PIE };
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>` +
    `<w:tbl><w:tblPr><w:tblW w:w="${e.ancho}" w:type="dxa"/>${bordesPie(e)}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="${izq}"/><w:gridCol w:w="${der}"/></w:tblGrid><w:tr>` +
    `<w:tc><w:tcPr><w:tcW w:w="${izq}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="left"/></w:pPr>${run(e.pie, estiloPie)}</w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="${der}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="right"/></w:pPr>` +
    `${run("Página ", estiloPie)}${campoWord("PAGE")}${run(" de ", estiloPie)}${campoWord("NUMPAGES")}</w:p></w:tc>` +
    "</w:tr></w:tbl></w:ftr>"
  );
}

/** Genera el .docx de Hugo con el membrete, los logos y el formato ejecutivo. */
export async function docxHugo(doc: DocumentoHugo, recursos: RecursosDocumento = SIN_RECURSOS): Promise<Uint8Array> {
  const e = estiloDocumento(doc);
  const medios = imagenesDelCuerpo(doc, recursos).map((clave, i) => {
    const imagen = recursos.imagenes.get(clave)!;
    return { clave, imagen, id: `rIdImg${i + 1}`, archivo: `imagen${i + 1}.${imagen.extension}` };
  });
  const relaciones = new Map(medios.map((m) => [m.clave, m.id]));
  const pagina = e.horizontal
    ? `<w:pgSz w:w="${CARTA.largo}" w:h="${CARTA.corto}" w:orient="landscape"/>`
    : `<w:pgSz w:w="${CARTA.corto}" w:h="${CARTA.largo}"/>`;
  const documento =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${cuerpo(doc, e, recursos, relaciones)}` +
    `<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/>` +
    `${pagina}<w:pgMar w:top="${doc.unaPagina ? 1480 : 1580}" w:right="${MARGEN}" w:bottom="${doc.unaPagina ? 960 : 1247}" w:left="${MARGEN}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>` +
    "</w:body></w:document>";

  const zip = new JSZip();
  zip.file("[Content_Types].xml", TIPOS);
  zip.file("_rels/.rels", RELS);
  zip.file("word/_rels/document.xml.rels", relsDocumento(medios));
  zip.file("word/document.xml", documento);
  zip.file("word/styles.xml", doc.unaPagina ? ESTILOS.replaceAll('w:val="22"', 'w:val="19"') : ESTILOS);
  zip.file("word/settings.xml", AJUSTES);
  zip.file("word/header1.xml", encabezado(recursos.logos, e));
  if (recursos.logos.length) {
    zip.file("word/_rels/header1.xml.rels", relsEncabezado(recursos.logos));
    recursos.logos.forEach((logo, i) => zip.file(`word/media/${archivoDeLogo(logo, i)}`, logo.bytes));
  }
  for (const m of medios) zip.file(`word/media/${m.archivo}`, m.imagen.bytes);
  zip.file("word/footer1.xml", pie(e));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
