import "server-only";
import JSZip from "jszip";
import type { CertificadoRedactado, TablaCertificado } from "@/db/schema";
import { escaparXml } from "@/lib/documentos/xml";

/**
 * Convierte lo que Hugo redactó en un Word de tamaño carta, listo para que la
 * entidad lo pase a su papelería: membrete y pie con el proyecto, recuadro de
 * nota para la entidad, ficha del proyecto en tabla, numerales, firma y
 * renglón de quién proyectó y revisó. Lo que va entre corchetes sale
 * resaltado en amarillo.
 */

/** Ancho útil en veinteavos de punto: carta (12.240) menos márgenes de 2,5 cm (1.418 cada uno). */
const ANCHO = 9404;

const FUENTE = "Arial";

type Opciones = { negrita?: boolean; cursiva?: boolean; tam?: number; color?: string };

/**
 * Partes de un texto: lo que va entre corchetes se resalta para que la entidad
 * lo complete, y lo que el modelo marcó con **asteriscos** sale en negrita sin
 * los asteriscos.
 */
export function trozos(texto: string): { texto: string; marcador: boolean; negrita?: true }[] {
  return texto.split(/(\*\*[^*]+\*\*)/).flatMap((parte) => {
    const negrita = /^\*\*[^*]+\*\*$/.test(parte);
    return (negrita ? parte.slice(2, -2) : parte)
      .split(/(\[[^\]]*\])/)
      .filter(Boolean)
      .map((t) => ({ texto: t, marcador: /^\[[^\]]*\]$/.test(t), ...(negrita ? { negrita: true as const } : {}) }));
  });
}

function run(texto: string, { negrita, cursiva, tam, color }: Opciones = {}, resaltar = false) {
  const props = [
    negrita && "<w:b/><w:bCs/>",
    cursiva && "<w:i/><w:iCs/>",
    color && `<w:color w:val="${color}"/>`,
    tam && `<w:sz w:val="${tam * 2}"/><w:szCs w:val="${tam * 2}"/>`,
    resaltar && '<w:highlight w:val="yellow"/>',
  ]
    .filter(Boolean)
    .join("");
  // Los saltos de línea del texto se vuelven saltos dentro del mismo párrafo.
  const partes = texto.split("\n").map((t) => `<w:t xml:space="preserve">${escaparXml(t)}</w:t>`);
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${partes.join("<w:br/>")}</w:r>`;
}

const runs = (texto: string, opciones: Opciones = {}) =>
  trozos(texto)
    .map((t) => run(t.texto, t.negrita ? { ...opciones, negrita: true } : opciones, t.marcador))
    .join("");

type Parrafo = {
  alineacion?: "both" | "center" | "left";
  antes?: number;
  despues?: number;
  sangria?: number;
  colgante?: number;
  mantenerConSiguiente?: boolean;
};

function parrafo(contenido: string, { alineacion = "both", antes = 0, despues = 120, sangria, colgante, mantenerConSiguiente }: Parrafo = {}) {
  const ind = sangria || colgante ? `<w:ind w:left="${sangria ?? 0}"${colgante ? ` w:hanging="${colgante}"` : ""}/>` : "";
  return (
    `<w:p><w:pPr>${mantenerConSiguiente ? "<w:keepNext/>" : ""}<w:spacing w:before="${antes}" w:after="${despues}" w:line="264" w:lineRule="auto"/>${ind}<w:jc w:val="${alineacion}"/></w:pPr>` +
    `${contenido}</w:p>`
  );
}

const texto = (t: string, opciones: Opciones & Parrafo = {}) => parrafo(runs(t, opciones), opciones);

/** Anchos de columna proporcionales al largo del texto, con un mínimo para que nada quede ilegible. */
export function anchosColumnas(tabla: TablaCertificado, ancho = ANCHO): number[] {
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
  // Lo que sobra por los mínimos se descuenta de la columna más ancha.
  const mayor = crudos.indexOf(Math.max(...crudos));
  crudos[mayor] -= exceso;
  return crudos;
}

const BORDES =
  '<w:tblBorders>' +
  ["top", "left", "bottom", "right", "insideH", "insideV"].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="A6A6A6"/>`).join("") +
  "</w:tblBorders>";

function celda(contenido: string, ancho: number, { fondo, derecha = false }: { fondo?: string; derecha?: boolean } = {}) {
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ""}</w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/>${derecha ? '<w:jc w:val="right"/>' : ""}</w:pPr>${contenido}</w:p></w:tc>`
  );
}

/** Cifra, porcentaje o código: se alinea a la derecha. */
const esCifra = (t: string) => /^[$\s]*-?[\d.,]+\s*%?$/.test(t.trim());

function tabla(t: TablaCertificado, { tam = 9, ultimaEsTotal = false }: { tam?: number; ultimaEsTotal?: boolean } = {}) {
  const anchos = anchosColumnas(t);
  const encabezado = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${t.columnas.map((c, i) => celda(runs(c, { negrita: true, tam }), anchos[i], { fondo: "D9E2F3" })).join("")}</w:tr>`;
  const filas = t.filas.map((f, k) => {
    const total = ultimaEsTotal && k === t.filas.length - 1;
    return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${t.columnas
      .map((_, i) => {
        const valor = f[i] ?? "";
        return celda(runs(valor, { tam, negrita: total }), anchos[i], { derecha: i > 0 && esCifra(valor) });
      })
      .join("")}</w:tr>`;
  });
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:jc w:val="center"/>${BORDES}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${anchos.map((a) => `<w:gridCol w:w="${a}"/>`).join("")}</w:tblGrid>${encabezado}${filas.join("")}</w:tbl>` +
    parrafo("", { despues: 60 })
  );
}

/** El recuadro amarillo con lo que la entidad debe revisar. Se borra antes de firmar. */
function recuadroNota(nota: string) {
  const contenido = run("Nota para la entidad (borrar antes de firmar). ", { negrita: true, tam: 9 }) + run(nota, { tam: 9 });
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/>${BORDES}</w:tblPr><w:tblGrid><w:gridCol w:w="${ANCHO}"/></w:tblGrid>` +
    `<w:tr>${celda(contenido, ANCHO, { fondo: "FFF2CC" })}</w:tr></w:tbl>` +
    parrafo("", { despues: 120 })
  );
}

/** Una tabla cuya última fila empieza por "Total" se imprime con esa fila en negrita. */
const terminaEnTotal = (t: TablaCertificado) => /^total/i.test(t.filas.at(-1)?.[0]?.trim() ?? "");

function cuerpo(c: CertificadoRedactado): string {
  const partes: string[] = [];
  if (c.notaParaLaEntidad.trim()) partes.push(recuadroNota(c.notaParaLaEntidad));
  partes.push(texto(c.lugarYFecha, { alineacion: "left", despues: 240 }));

  if (c.destinatario.length) partes.push(texto(c.destinatario.join("\n"), { alineacion: "left", despues: 240 }));
  if (c.referencia) partes.push(parrafo(run("Referencia: ", { negrita: true }) + runs(c.referencia), { alineacion: "left", despues: 240 }));

  const verbo = () => texto(c.verbo, { negrita: true, tam: 12, alineacion: "center", antes: 120, despues: 240 });
  if (c.quienCertifica.trim()) partes.push(texto(c.quienCertifica, { negrita: true, tam: 12, alineacion: "center", antes: 120, despues: 60 }));
  if (!c.verboDespuesDeFicha) partes.push(verbo());

  for (const p of c.introduccion) partes.push(texto(p));
  if (c.ficha.length) partes.push(tabla({ columnas: ["Dato", "Detalle"], filas: c.ficha.map((f) => [f.dato, f.detalle]) }, { tam: 9 }));
  if (c.verboDespuesDeFicha) partes.push(verbo());

  for (const n of c.numerales) {
    const [primero, ...resto] = n.parrafos;
    const titulo = n.titulo.trim() ? run(`${n.titulo.trim()} `, { negrita: true }) : "";
    if (titulo || primero) partes.push(parrafo(titulo + runs(primero ?? ""), { mantenerConSiguiente: Boolean(n.tabla) && resto.length === 0 }));
    for (const p of resto) partes.push(texto(p));
    if (n.tabla && n.tabla.columnas.length) partes.push(tabla(n.tabla, { tam: n.tabla.columnas.length > 5 ? 8 : 9, ultimaEsTotal: terminaEnTotal(n.tabla) }));
    for (const p of n.notas) partes.push(texto(p));
    for (const v of n.vinetas) partes.push(parrafo(run("•\t") + runs(v), { sangria: 720, colgante: 360 }));
  }

  for (const p of c.cierre) partes.push(texto(p, { antes: 120 }));

  // Espacio para la firma.
  partes.push(parrafo("", { despues: 720 }));
  partes.push(texto("______________________________________", { alineacion: "left", despues: 0 }));
  partes.push(texto(c.firma.nombre, { negrita: true, alineacion: "left", despues: 0 }));
  partes.push(texto(c.firma.cargo, { alineacion: "left", despues: 0 }));
  partes.push(texto(c.firma.entidad, { alineacion: "left", despues: 360 }));
  partes.push(texto("Proyectó: [nombre y cargo]     Revisó: [nombre y cargo]     Aprobó: [nombre y cargo]", { tam: 8, alineacion: "left" }));
  return partes.join("");
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const TIPOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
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

const gris = { cursiva: true, tam: 9, color: "808080" };

function encabezado(membrete: string) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${texto(membrete, { ...gris, alineacion: "center" })}</w:hdr>`;
}

function pie(linea: string) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${texto(linea, { tam: 8, color: "808080", alineacion: "center", despues: 0 })}</w:ftr>`;
}

/** El Word del certificado. `pieDePagina` identifica el proyecto en cada página. */
export async function docxCertificado(c: CertificadoRedactado, pieDePagina: string): Promise<Uint8Array> {
  const documento =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${cuerpo(c)}` +
    `<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId4"/>` +
    `<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1247" w:left="1418" w:header="709" w:footer="567" w:gutter="0"/></w:sectPr>` +
    "</w:body></w:document>";

  const zip = new JSZip();
  zip.file("[Content_Types].xml", TIPOS);
  zip.file("_rels/.rels", RELS);
  zip.file("word/_rels/document.xml.rels", RELS_DOCUMENTO);
  zip.file("word/document.xml", documento);
  zip.file("word/styles.xml", ESTILOS);
  zip.file("word/settings.xml", AJUSTES);
  zip.file("word/header1.xml", encabezado(c.membrete));
  zip.file("word/footer1.xml", pie(pieDePagina));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
