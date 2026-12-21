import "server-only";
import JSZip from "jszip";
import type { LogoAliados } from "@/lib/documentos/logo-aliados";
import { escaparXml } from "@/lib/documentos/xml";

/**
 * Arma un Word (.docx) de tamaño carta con el mismo estilo limpio de los
 * certificados: membrete superior con el logo de Aliados Oxi, pie de página
 * con numeración, recuadro amarillo para notas de revisión, ficha resumen en
 * tabla, secciones con negritas, viñetas, tablas y firmas opcionales. Lo que
 * va entre corchetes sale resaltado en amarillo.
 */

/** Ancho útil en veinteavos de punto: carta (12.240) menos márgenes de 2,5 cm (1.418 cada uno). */
const ANCHO = 9404;

const FUENTE = "Arial";
const COLOR_NOCHE = "072A40";
const COLOR_GRIS = "64748B";
const COLOR_PIE = "808080";
const COLOR_ENCABEZADO_TABLA = "D9E2F3";
const COLOR_NOTA = "FFF2CC";
const COLOR_BORDE = "A6A6A6";

export type TablaHugo = {
  columnas: readonly string[];
  filas: readonly (readonly string[])[];
};

export type FichaHugo = {
  dato: string;
  detalle: string;
};

export type SeccionHugo = {
  encabezado: string;
  texto: string;
  vinetas?: readonly string[];
  tabla?: TablaHugo;
};

export type FirmaHugo = {
  nombre: string;
  cargo: string;
  entidad: string;
};

export type DocumentoHugo = {
  titulo: string;
  subtitulo?: string;
  nota?: string;
  ficha?: readonly FichaHugo[];
  secciones: readonly SeccionHugo[];
  firmas?: readonly FirmaHugo[];
};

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
  trozosTexto(texto)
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

function anchosColumnas(tabla: TablaHugo, ancho = ANCHO): number[] {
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
  { tam = 9, ultimaEsTotal = false, primeraColumnaNegrita = false }: { tam?: number; ultimaEsTotal?: boolean; primeraColumnaNegrita?: boolean } = {},
) {
  const anchos = anchosColumnas(t);
  const encabezado =
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>` +
    t.columnas.map((c, i) => celda(runs(c, { negrita: true, tam, color: COLOR_NOCHE }), anchos[i], { fondo: COLOR_ENCABEZADO_TABLA })).join("") +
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
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:jc w:val="center"/>${BORDES_TABLA}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${anchos.map((a) => `<w:gridCol w:w="${a}"/>`).join("")}</w:tblGrid>${encabezado}${filas.join("")}</w:tbl>` +
    parrafo("", { despues: 80 })
  );
}

function recuadroNota(nota: string) {
  const contenido = run("Nota para revisión. ", { negrita: true, tam: 9, color: COLOR_NOCHE }) + runs(nota, { tam: 9 });
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/>${BORDES_TABLA}</w:tblPr><w:tblGrid><w:gridCol w:w="${ANCHO}"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(contenido, ANCHO, { fondo: COLOR_NOTA })}</w:tr></w:tbl>` +
    parrafo("", { despues: 120 })
  );
}

const LINEA_FIRMA = "______________________________________";

function firmas(lista: readonly FirmaHugo[]): string {
  const bloque = (f: FirmaHugo, alineacion: "left" | "center") =>
    [
      parrafoTexto(LINEA_FIRMA, { alineacion, despues: 0 }),
      parrafoTexto(f.nombre, { negrita: true, alineacion, despues: 0 }),
      f.cargo.trim() ? parrafoTexto(f.cargo, { alineacion, despues: 0 }) : "",
      f.entidad.trim() ? parrafoTexto(f.entidad, { alineacion, despues: 0 }) : "",
    ].join("");
  const espacio = parrafo("", { despues: 600 });
  if (lista.length === 1) return espacio + bloque(lista[0], "left") + parrafo("", { despues: 180 });
  const ancho = Math.floor(ANCHO / lista.length);
  const celdas = lista
    .map((f) => `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/></w:tcPr>${bloque(f, "center")}</w:tc>`)
    .join("");
  return (
    espacio +
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/>${SIN_BORDES}<w:tblLayout w:type="fixed"/></w:tblPr>` +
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

function cuerpo(doc: DocumentoHugo): string {
  const partes: string[] = [];

  if (doc.nota?.trim()) partes.push(recuadroNota(doc.nota.trim()));

  partes.push(
    parrafoTexto(doc.titulo.trim(), {
      negrita: true,
      tam: 13,
      color: COLOR_NOCHE,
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
      tabla(
        { columnas: ["Dato", "Detalle"], filas: doc.ficha.map((f) => [f.dato, f.detalle]) },
        { tam: 9, primeraColumnaNegrita: true },
      ),
    );
  }

  for (const s of doc.secciones) {
    const titulo = s.encabezado.trim();
    if (titulo) {
      partes.push(
        parrafoTexto(titulo, {
          negrita: true,
          tam: 11.5,
          color: COLOR_NOCHE,
          alineacion: "left",
          antes: 220,
          despues: 80,
          mantenerConSiguiente: true,
          bordeInferior: COLOR_ENCABEZADO_TABLA,
        }),
      );
    }

    for (const p of dividirParrafos(s.texto)) {
      partes.push(parrafoTexto(p));
    }

    if (s.vinetas?.length) {
      for (const v of s.vinetas) {
        partes.push(parrafo(run("•\t", { color: COLOR_NOCHE }) + runs(v), { sangria: 720, colgante: 360, despues: 60 }));
      }
      partes.push(parrafo("", { despues: 40 }));
    }

    if (s.tabla && s.tabla.columnas.length > 0 && s.tabla.filas.length > 0) {
      partes.push(
        tabla(s.tabla, {
          tam: s.tabla.columnas.length > 5 ? 8 : 9,
          ultimaEsTotal: terminaEnTotal(s.tabla),
        }),
      );
    }
  }

  if (doc.firmas?.length) {
    partes.push(firmas(doc.firmas));
  }

  return partes.join("");
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const TIPOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="png" ContentType="image/png"/>' +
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

const RELS_DOCUMENTO =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
  '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
  "</Relationships>";

const ESTILOS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>` +
  `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FUENTE}" w:hAnsi="${FUENTE}" w:eastAsia="${FUENTE}" w:cs="${FUENTE}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="es-CO"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `<w:style w:type="table" w:default="1" w:styleId="TablaNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>` +
  `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  "</w:styles>";

const AJUSTES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}><w:defaultTabStop w:val="360"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

/** Alto del logo en el membrete: 1,35 cm en EMU, con tope de 5 cm de ancho. */
const ALTO_LOGO = 486000;
const ANCHO_MAXIMO_LOGO = 1800000;

function dibujoLogo(logo: LogoAliados) {
  const ancho = Math.min(Math.round((ALTO_LOGO * logo.ancho) / Math.max(logo.alto, 1)), ANCHO_MAXIMO_LOGO);
  const alto = ancho === ANCHO_MAXIMO_LOGO ? Math.round((ancho * logo.alto) / Math.max(logo.ancho, 1)) : ALTO_LOGO;
  const nombre = escaparXml(logo.nombre);
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${ancho}" cy="${alto}"/><wp:docPr id="1" name="${nombre}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="${nombre}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    '<pic:blipFill><a:blip r:embed="rIdLogo1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${ancho}" cy="${alto}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
  );
}

const BORDES_MEMBRETE =
  "<w:tblBorders>" +
  '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  `<w:bottom w:val="single" w:sz="8" w:space="0" w:color="${COLOR_NOCHE}"/>` +
  '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  "</w:tblBorders>";

const BORDES_PIE =
  "<w:tblBorders>" +
  `<w:top w:val="single" w:sz="4" w:space="0" w:color="${COLOR_ENCABEZADO_TABLA}"/>` +
  '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
  "</w:tblBorders>";

/** Membrete institucional: logo de Aliados Oxi a la izquierda y texto institucional a la derecha. */
function encabezado(logo: LogoAliados | null) {
  const izq = 3200;
  const der = ANCHO - izq;
  const celdaLogo = logo
    ? `<w:tc><w:tcPr><w:tcW w:w="${izq}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
      `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="left"/></w:pPr>${dibujoLogo(logo)}</w:p></w:tc>`
    : `<w:tc><w:tcPr><w:tcW w:w="${izq}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
      `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="left"/></w:pPr>${run("ALIADOS OXI", { negrita: true, tam: 11, color: COLOR_NOCHE })}</w:p></w:tc>`;

  const celdaTexto =
    `<w:tc><w:tcPr><w:tcW w:w="${der}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="20"/><w:jc w:val="right"/></w:pPr>${run("ALIADOS OXI", { negrita: true, tam: 10, color: COLOR_NOCHE })}</w:p>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="right"/></w:pPr>${run("Obras por Impuestos", { tam: 8.5, color: COLOR_GRIS })}</w:p></w:tc>`;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr ${NS} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/>${BORDES_MEMBRETE}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="${izq}"/><w:gridCol w:w="${der}"/></w:tblGrid>` +
    `<w:tr>${celdaLogo}${celdaTexto}</w:tr></w:tbl>` +
    parrafo("", { despues: 120 }) +
    "</w:hdr>"
  );
}

const RELS_ENCABEZADO =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rIdLogo1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/aliados.png"/>' +
  "</Relationships>";

function campoWord(nombre: "PAGE" | "NUMPAGES") {
  const props = `<w:rPr><w:color w:val="${COLOR_PIE}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>`;
  return (
    `<w:r>${props}<w:fldChar w:fldCharType="begin"/></w:r>` +
    `<w:r>${props}<w:instrText xml:space="preserve"> ${nombre} </w:instrText></w:r>` +
    `<w:r>${props}<w:fldChar w:fldCharType="separate"/></w:r>` +
    `<w:r>${props}<w:fldChar w:fldCharType="end"/></w:r>`
  );
}

function pie(titulo: string) {
  const corto = titulo.trim().length > 75 ? `${titulo.trim().slice(0, 72)}...` : titulo.trim();
  const izq = 7200;
  const der = ANCHO - izq;
  const estiloPie = { tam: 8, color: COLOR_PIE };
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>` +
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/>${BORDES_PIE}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="${izq}"/><w:gridCol w:w="${der}"/></w:tblGrid><w:tr>` +
    `<w:tc><w:tcPr><w:tcW w:w="${izq}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="left"/></w:pPr>${run(corto, estiloPie)}</w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="${der}" w:type="dxa"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="right"/></w:pPr>` +
    `${run("Página ", estiloPie)}${campoWord("PAGE")}${run(" de ", estiloPie)}${campoWord("NUMPAGES")}</w:p></w:tc>` +
    "</w:tr></w:tbl></w:ftr>"
  );
}

/** Genera el .docx de Hugo con membrete de Aliados Oxi y formato ejecutivo. */
export async function docxHugo(doc: DocumentoHugo, logo: LogoAliados | null): Promise<Uint8Array> {
  const documento =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${cuerpo(doc)}` +
    `<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/>` +
    `<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1580" w:right="1418" w:bottom="1247" w:left="1418" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>` +
    "</w:body></w:document>";

  const zip = new JSZip();
  zip.file("[Content_Types].xml", TIPOS);
  zip.file("_rels/.rels", RELS);
  zip.file("word/_rels/document.xml.rels", RELS_DOCUMENTO);
  zip.file("word/document.xml", documento);
  zip.file("word/styles.xml", ESTILOS);
  zip.file("word/settings.xml", AJUSTES);
  zip.file("word/header1.xml", encabezado(logo));
  if (logo) {
    zip.file("word/_rels/header1.xml.rels", RELS_ENCABEZADO);
    zip.file("word/media/aliados.png", logo.bytes);
  }
  zip.file("word/footer1.xml", pie(doc.titulo));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
