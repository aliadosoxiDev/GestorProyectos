import "server-only";
import JSZip from "jszip";
import { escaparXml } from "@/lib/documentos/xml";
import { sinRayas } from "@/lib/texto";
import { calcularHoja, letraColumna, type CeldaCalculo, type Dato, type TipoColumna } from "../domain/hoja-calculo";

/**
 * Arma un Excel (.xlsx) en OOXML directo: SheetJS Community no guarda estilos.
 * Cada hoja lleva título, instrucciones, encabezado fijo, tipos de número,
 * fórmulas con su valor ya calculado, celdas amarillas para llenar y total.
 * No necesita el sandbox de Python, así que sirve donde no hay dónde ejecutar.
 */

export type ColumnaExcel = {
  titulo: string;
  tipo: TipoColumna;
  /** Con los títulos de otras columnas entre llaves: `{Cantidad} * {Valor unitario}`. */
  formula?: string;
  /** La llena quien recibe el archivo: sale en amarillo. */
  llenar?: boolean;
  /** Va en la fila de total. */
  sumar?: boolean;
};

export type HojaExcel = {
  nombre: string;
  titulo?: string;
  instrucciones?: readonly string[];
  columnas: readonly ColumnaExcel[];
  filas: readonly (readonly Dato[])[];
};

export type LibroHugo = { titulo: string; subtitulo?: string; hojas: readonly HojaExcel[]; fuentes?: readonly string[] };

const COLOR_AZUL_NOCHE = "072A40";
const COLOR_LLENAR = "FFF2CC";
const COLOR_TOTAL = "E5E7EB";
/** Un número con decimales tiene su propio formato: uno solo para los dos dejaría la coma colgando en los enteros. */
type Presentacion = TipoColumna | "decimal";
const FORMATOS_NUMERO: Record<Presentacion, number> = { texto: 49, numero: 3, decimal: 167, pesos: 164, porcentaje: 165, fecha: 166 };
const TIPOS: readonly Presentacion[] = ["texto", "numero", "decimal", "pesos", "porcentaje", "fecha"];
const CLASES = ["dato", "llenar", "total"] as const;
type Clase = (typeof CLASES)[number];

/** Estilos fijos, antes de los de las celdas de datos. */
const ESTILO = { base: 0, titulo: 1, subtitulo: 2, nota: 3, encabezado: 4 };
const estiloDato = (tipo: Presentacion, clase: Clase) => 5 + CLASES.indexOf(clase) * TIPOS.length + TIPOS.indexOf(tipo);

const relleno = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;

function estilosXml(): string {
  const datos = CLASES.flatMap((clase) =>
    TIPOS.map((tipo) => {
      const alineacion = tipo === "texto" ? '<alignment vertical="top" wrapText="1"/>' : '<alignment horizontal="right" vertical="top"/>';
      const fondo = clase === "llenar" ? 3 : clase === "total" ? 4 : 0;
      return `<xf numFmtId="${FORMATOS_NUMERO[tipo]}" fontId="${clase === "total" ? 4 : 0}" fillId="${fondo}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alineacion}</xf>`;
    }),
  );
  const fijos = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
  ];
  const fuente = (extra: string, tam: number, color = "FF1F2937") => `<font>${extra}<sz val="${tam}"/><color rgb="${color}"/><name val="Arial"/><family val="2"/></font>`;
  const lado = (n: string) => `<${n} style="thin"><color rgb="FFA6A6A6"/></${n}>`;
  const xfs = [...fijos, ...datos];
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="4"><numFmt numFmtId="164" formatCode="&quot;$&quot;\\ #,##0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/><numFmt numFmtId="167" formatCode="#,##0.00####"/></numFmts>' +
    `<fonts count="5">${fuente("", 10)}${fuente("<b/>", 14, `FF${COLOR_AZUL_NOCHE}`)}${fuente("", 10, "FF64748B")}${fuente("<b/>", 10, "FFFFFFFF")}${fuente("<b/>", 10)}</fonts>` +
    `<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${relleno(COLOR_AZUL_NOCHE)}${relleno(COLOR_LLENAR)}${relleno(COLOR_TOTAL)}</fills>` +
    `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map(lado).join("")}<diagonal/></border></borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><fill><patternFill><bgColor rgb="FFFFB3B3"/></patternFill></fill></dxf></dxfs></styleSheet>`
  );
}

function celdaXml(ref: string, estilo: number, celda: CeldaCalculo): string {
  if (!celda) return `<c r="${ref}" s="${estilo}"/>`;
  if ("numero" in celda) return `<c r="${ref}" s="${estilo}"><v>${celda.numero}</v></c>`;
  if ("formula" in celda) {
    const f = `<f>${escaparXml(celda.formula)}</f>`;
    return celda.valor === null ? `<c r="${ref}" s="${estilo}" t="str">${f}<v></v></c>` : `<c r="${ref}" s="${estilo}">${f}<v>${celda.valor}</v></c>`;
  }
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(sinRayas(celda.texto))}</t></is></c>`;
}

/** Líneas que ocupa un texto en una columna de `ancho` caracteres. */
const lineas = (texto: string, ancho: number) => texto.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 0.98) / ancho)), 0);
const ALTO_LINEA = 13.5;
/** Lo más alta que Excel admite una fila. */
const ALTO_MAXIMO = 409;
const alto = (n: number, minimo = 15, ajustable = false) => ` ht="${Math.min(Math.max(n * ALTO_LINEA + 3, minimo), ALTO_MAXIMO)}"${ajustable ? "" : ' customHeight="1"'}`;

const valorDe = (celda: CeldaCalculo): number | null => (!celda || "texto" in celda ? null : "numero" in celda ? celda.numero : celda.valor);

const largoVisible = (celda: CeldaCalculo, tipo: TipoColumna) => {
  if (celda && "texto" in celda) return celda.texto.length;
  const n = valorDe(celda);
  if (n === null) return 0;
  return tipo === "porcentaje" ? 7 : Math.round(Math.abs(n)).toLocaleString("es-CO").length + 4;
};

function hojaXml(hoja: HojaExcel, libro: LibroHugo, primera: boolean) {
  const n = hoja.columnas.length;
  const ultima = letraColumna(n - 1);
  const preambulo: { texto: string; estilo: number; minimo?: number }[] = [
    { texto: hoja.titulo?.trim() || libro.titulo, estilo: ESTILO.titulo, minimo: 24 },
    ...(libro.subtitulo?.trim() ? [{ texto: libro.subtitulo.trim(), estilo: ESTILO.subtitulo }] : []),
    ...(hoja.instrucciones ?? []).map((t, i) => ({ texto: `${i + 1}. ${t}`, estilo: ESTILO.nota })),
  ];
  const filaEncabezado = preambulo.length + 2;
  const { celdas, total, soloOpcionales } = calcularHoja(hoja.columnas, hoja.filas, filaEncabezado + 1);

  const anchos = hoja.columnas.map((c, i) => {
    const visibles = [...celdas, ...(total ? [total] : [])].map((f) => largoVisible(f[i], c.tipo));
    const palabra = Math.max(...c.titulo.split(/\s+/).map((p) => p.length));
    const minimo = Math.max(palabra + 3, c.tipo === "pesos" ? 22 : c.tipo === "fecha" ? 14 : c.tipo === "texto" && c.llenar ? 28 : 9, Math.ceil(c.titulo.length / 2) + 2);
    return Math.min(Math.max(...visibles.map((v) => v + 2), minimo), c.tipo === "texto" ? 48 : 24);
  });
  const anchoTotal = anchos.reduce((a, b) => a + b, 0);
  const presentacion = hoja.columnas.map((c, i): Presentacion => (c.tipo === "numero" && celdas.some((f) => !Number.isInteger(valorDe(f[i]) ?? 0)) ? "decimal" : c.tipo));

  const filas: string[] = preambulo.map(
    (p, i) => `<row r="${i + 1}"${alto(lineas(p.texto, anchoTotal * (p.estilo === ESTILO.titulo ? 0.65 : 1)) * (p.estilo === ESTILO.titulo ? 1.4 : 1), p.minimo)}>${celdaXml(`A${i + 1}`, p.estilo, { texto: p.texto })}</row>`,
  );
  const altoTitulos = Math.max(...hoja.columnas.map((c, i) => lineas(c.titulo, anchos[i] - 1)));
  filas.push(
    `<row r="${filaEncabezado}"${alto(altoTitulos, 24)}>${hoja.columnas.map((c, i) => celdaXml(`${letraColumna(i)}${filaEncabezado}`, ESTILO.encabezado, { texto: c.titulo })).join("")}</row>`,
  );
  const ajustable = hoja.columnas.some((c) => c.llenar);
  celdas.forEach((fila, k) => {
    const r = filaEncabezado + 1 + k;
    const altura = Math.max(1, ...fila.map((c, i) => (c && "texto" in c ? lineas(c.texto, anchos[i]) : 1)));
    filas.push(
      `<row r="${r}"${alto(altura, 15, ajustable)}>${fila.map((c, i) => celdaXml(`${letraColumna(i)}${r}`, estiloDato(presentacion[i], hoja.columnas[i].llenar ? "llenar" : "dato"), c)).join("")}</row>`,
    );
  });
  const ultimaDeDatos = filaEncabezado + celdas.length;
  if (total) {
    const r = ultimaDeDatos + 1;
    const conRotulo = total.map((c, i): CeldaCalculo => (i === 0 && !c ? { texto: "Total" } : c));
    filas.push(`<row r="${r}"${alto(1, 18)}>${conRotulo.map((c, i) => celdaXml(`${letraColumna(i)}${r}`, estiloDato(i === 0 && c && "texto" in c ? "texto" : presentacion[i], "total"), c)).join("")}</row>`);
  }

  const alertas = hoja.columnas.map((c, i) => {
    if (!c.llenar || c.tipo === "texto" || c.formula || !celdas.length) return "";
    const letra = letraColumna(i);
    const ref = letra + (filaEncabezado + 1);
    // NO COTIZADO, NO APLICA y N/A solo se eximen en una casilla obligatoria, donde la fila vacía es lo esperado.
    const regla = soloOpcionales.has(i) ? `ISTEXT(${ref})` : `AND(ISTEXT(${ref}),${ref}<>"NO COTIZADO",${ref}<>"NO APLICA",${ref}<>"N/A")`;
    return `<conditionalFormatting sqref="${ref}:${letra}${ultimaDeDatos}"><cfRule type="expression" dxfId="0" priority="${i + 1}"><formula>${escaparXml(regla)}</formula></cfRule></conditionalFormatting>`;
  }).join("");
  const combinadas = n > 1 ? `<mergeCells count="${preambulo.length}">${preambulo.map((_, i) => `<mergeCell ref="A${i + 1}:${ultima}${i + 1}"/>`).join("")}</mergeCells>` : "";
  const filtro = celdas.length > 5 ? `<autoFilter ref="A${filaEncabezado}:${ultima}${ultimaDeDatos}"/>` : "";
  const xml = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${primera ? ' tabSelected="1"' : ""} workbookViewId="0">` +
    `<pane ySplit="${filaEncabezado}" topLeftCell="A${filaEncabezado + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${filaEncabezado + 1}" sqref="A${filaEncabezado + 1}"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/><cols>${anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${filas.join("")}</sheetData>${filtro}${combinadas}${alertas}` +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    `<pageSetup paperSize="1" orientation="${anchoTotal > 95 ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;CPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`
  );
  return { xml, filaEncabezado };
}

/** Nombres de hoja que Excel acepta: sin signos reservados, hasta 31 caracteres y sin repetir. */
function nombresDeHojas(hojas: readonly HojaExcel[]): string[] {
  const usados = new Set<string>();
  return hojas.map((h, i) => {
    const base = sinRayas(h.nombre).replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").replace(/^[\s']+|[\s']+$/g, "").slice(0, 31).trim() || `Hoja ${i + 1}`;
    let nombre = base;
    for (let k = 2; usados.has(nombre.toLowerCase()); k++) nombre = `${base.slice(0, 28)} ${k}`;
    usados.add(nombre.toLowerCase());
    return nombre;
  });
}

/** Genera el .xlsx. Lanza `FormulaInvalidaError` si una fórmula no se entiende. */
export async function xlsxHugo(libro: LibroHugo): Promise<Uint8Array> {
  const hojas: HojaExcel[] = [...libro.hojas];
  if (libro.fuentes?.length) {
    hojas.push({ nombre: "Fuentes", titulo: "Fuentes y supuestos", columnas: [{ titulo: "N.º", tipo: "numero" }, { titulo: "Fuente o supuesto", tipo: "texto" }], filas: libro.fuentes.map((f, i) => [{ numero: i + 1 }, { texto: f }]) });
  }
  const nombres = nombresDeHojas(hojas);
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const PAQUETE = "http://schemas.openxmlformats.org/package/2006";
  const TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const zip = new JSZip();
  const encabezados = hojas.map((h, i) => {
    const hoja = hojaXml(h, libro, i === 0);
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, hoja.xml);
    const nombre = escaparXml(nombres[i].replaceAll("'", "''"));
    return `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${nombre}'!$${hoja.filaEncabezado}:$${hoja.filaEncabezado}</definedName>`;
  });
  zip.file(
    "[Content_Types].xml",
    `${xml}<Types xmlns="${PAQUETE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/>` +
      `${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TIPO}.worksheet+xml"/>`).join("")}</Types>`,
  );
  zip.file("_rels/.rels", `${xml}<Relationships xmlns="${PAQUETE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file(
    "xl/workbook.xml",
    `${xml}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView activeTab="0"/></bookViews>` +
      `<sheets>${nombres.map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${encabezados.join("")}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `${xml}<Relationships xmlns="${PAQUETE}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}` +
      `<Relationship Id="rId${hojas.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file("xl/styles.xml", estilosXml());
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
