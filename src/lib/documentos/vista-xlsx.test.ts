import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { aplicarTinte } from "./estilos-xlsx";
import { cuerpoMiniaturaLibro, paginaHtmlCsv, paginaHtmlLibro } from "./vista-xlsx";

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** Libro escrito a mano: SheetJS no escribe estilos, así que hay que armar el paquete. */
async function libroConFormato(hoja: string) {
  const zip = new JSZip();
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>');
  zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<workbook ${NS}><sheets><sheet name="Lista" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
  zip.file("xl/styles.xml", `<styleSheet ${NS}><fonts><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFC00000"/><name val="Arial"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC000"/></patternFill></fill></fills><borders><border/><border><left/><right style="medium"><color rgb="FF112233"/></right></border></borders><cellXfs><xf fontId="0" fillId="0" borderId="0"/><xf fontId="1" fillId="2" borderId="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="4"/><xf numFmtId="14"/><xf fillId="2"/></cellXfs></styleSheet>`);
  zip.file("xl/sharedStrings.xml", `<sst ${NS}><si><t>Requisito</t></si><si><r><t xml:space="preserve">Ver </t></r><r><rPr><b/><color rgb="FF0000FF"/></rPr><t>&lt;Anexo&gt;</t></r></si></sst>`);
  zip.file("xl/worksheets/sheet1.xml", `<worksheet ${NS}>${hoja}</worksheet>`);
  return zip.generateAsync({ type: "uint8array" });
}

/** Declaraciones de la clase que lleva la celda con ese contenido. */
function cssDe(html: string, contenido: string) {
  const clase = new RegExp(`<td[^>]*class="(k\\d+)"[^>]*>${contenido}`).exec(html)?.[1];
  return clase ? (new RegExp(`\\.${clase}\\{([^}]*)\\}`).exec(html)?.[1] ?? "") : "";
}

describe("paginaHtmlLibro", () => {
  it("conserva fuentes, rellenos, bordes, alineación, combinadas, anchos y texto enriquecido", async () => {
    const html = await paginaHtmlLibro(
      await libroConFormato(
        '<cols><col min="1" max="1" width="30" customWidth="1"/><col min="3" max="3" width="10" hidden="1"/></cols>' +
          '<sheetData><row r="1" ht="30" customHeight="1"><c r="A1" s="1" t="s"><v>0</v></c><c r="B1" s="1"/></row>' +
          '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="2"><v>1234567.5</v></c></row>' +
          '<row r="3" hidden="1"><c r="A3" t="inlineStr"><is><t>Fila oculta</t></is></c></row>' +
          '<row r="4"><c r="A4" s="3"><v>46022</v></c></row></sheetData>' +
          '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>',
      ),
      { titulo: "Lista" },
    );

    const css = cssDe(html, "Requisito");
    expect(css).toContain("font-weight:700");
    expect(css).toContain("color:#C00000");
    expect(css).toContain("background:#FFC000");
    expect(css).toContain("border-right:2px solid #112233");
    expect(css).toContain("text-align:center");
    expect(css).toContain("vertical-align:middle");
    expect(html).toMatch(/colspan="2"[^>]*>Requisito/);
    expect(html).toContain('<col style="width:210px">');
    expect(html).toContain('<tr style="height:40px"><th scope="row">1</th>');
    expect(html).toMatch(/<span style="[^"]*font-weight:700[^"]*color:#0000FF">&#60;Anexo&#62;<\/span>/);
    expect(html).toContain("1.234.567,50");
    expect(html).toContain("31/12/2025");
    expect(html).not.toContain("Fila oculta");
    expect(html).not.toContain('<th scope="col">C</th>');
    expect(html).not.toContain("<script");
  });

  it("deja las filas inmovilizadas en el encabezado y respeta la cuadrícula apagada", async () => {
    const html = await paginaHtmlLibro(
      await libroConFormato(
        '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews>' +
          '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2"><v>7</v></c></row></sheetData>',
      ),
      { titulo: "Lista" },
    );
    const encabezado = /<thead>(.*?)<\/thead>/.exec(html)?.[1] ?? "";
    expect(encabezado).toContain("Requisito");
    expect(encabezado).not.toContain('<th scope="row">2</th>');
    expect(html).toContain('<table class="lisa"');
  });

  it("dibuja una pestaña por hoja visible y avisa cuando recorta filas", async () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(Array.from({ length: 2_500 }, (_, i) => [`Fila ${i + 1}`])), "Larga");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Corta"]]), "Resumen");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["x"]]), "Interna");
    libro.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 2 }] };
    const html = await paginaHtmlLibro(new Uint8Array(XLSX.write(libro, { type: "buffer", bookType: "xlsx" })), { titulo: "x" });

    expect(html.match(/<label for="h\d+"/g)).toHaveLength(2);
    expect(html).not.toContain("Interna");
    expect(html).toContain("Fila 2000<");
    expect(html).not.toContain("Fila 2001<");
    expect(html.match(/class="aviso"/g)).toHaveLength(1);
    expect(html).toContain("primeras 2.000 filas");
  });

  it("no avisa de un recorte si las filas de más solo tienen formato", async () => {
    const hoja = (final: string) =>
      `<dimension ref="A1:A3000"/><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="3000">${final}</row></sheetData>`;
    const vacia = await paginaHtmlLibro(await libroConFormato(hoja('<c r="A3000" s="1"/>')), { titulo: "x" });
    const conDatos = await paginaHtmlLibro(await libroConFormato(hoja('<c r="A3000"><v>5</v></c>')), { titulo: "x" });
    expect(vacia).not.toContain('class="aviso"');
    expect(conDatos).toContain('class="aviso"');
  });

  it("abre los .xls antiguos, sin colores pero con la cuadrícula", async () => {
    const bytes = await readFile(path.resolve(import.meta.dirname, "../../../test/archivos/cronograma.xlsx"));
    const xls = XLSX.write(XLSX.read(bytes), { type: "buffer", bookType: "biff8" });
    const html = await paginaHtmlLibro(new Uint8Array(xls), { titulo: "x" });
    expect(html).toContain('<th scope="col">A</th>');
    expect(html).toContain("<td");
  });

  it("muestra fechas con el mes en español sin alterar texto normal", async () => {
    const zip = new JSZip();
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    zip.file("xl/workbook.xml", `<workbook ${NS}><sheets><sheet name="Fechas" sheetId="1" r:id="rId1"/></sheets></workbook>`);
    zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`);
    zip.file(
      "xl/styles.xml",
      `<styleSheet ${NS}><numFmts count="4"><numFmt numFmtId="164" formatCode="dd-mmm-yyyy"/><numFmt numFmtId="165" formatCode="dd &quot;de&quot; mmmm &quot;de&quot; yyyy"/><numFmt numFmtId="166" formatCode="d-mmm-yy"/><numFmt numFmtId="167" formatCode="mmmm yyyy"/></numFmts><fonts><font><sz val="11"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders><border/></borders><cellXfs><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="166" applyNumberFormat="1"/><xf numFmtId="167" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    );
    // 46387 = 31/12/2026, 46157 = 15/05/2026
    zip.file(
      "xl/worksheets/sheet1.xml",
      `<worksheet ${NS}><sheetData>` +
        '<row r="1"><c r="A1" s="1"><v>46387</v></c><c r="B1" s="2"><v>46387</v></c></row>' +
        '<row r="2"><c r="A2" s="3"><v>46157</v></c><c r="B2" s="4"><v>46157</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>January review</t></is></c></row>' +
        "</sheetData></worksheet>",
    );
    const html = await paginaHtmlLibro(await zip.generateAsync({ type: "uint8array" }), { titulo: "Fechas" });
    expect(html).toContain("31-dic-2026");
    expect(html).toContain("31 de diciembre de 2026");
    expect(html).toContain("15-may-26");
    expect(html).toContain("mayo 2026");
    expect(html).not.toContain("31-Dec-2026");
    expect(html).not.toContain("December");
    // Una celda de texto normal no se traduce.
    expect(html).toContain("January review");
  });

  it("muestra las fórmulas sin valor guardado en vez de dejarlas vacías, sin tocar las que dan cadena vacía", async () => {
    const html = await paginaHtmlLibro(
      await libroConFormato(
        '<sheetData>' +
          '<row r="1"><c r="A1"><v>10</v></c><c r="B1"><f>SUM(A1:A1)</f></c></row>' +
          '<row r="2"><c r="A2"><v>20</v></c><c r="B2" t="str"><f>IF(A2=0,"","x")</f><v></v></c></row>' +
          '<row r="3"><c r="A3"><v>30</v></c><c r="B3"><f>A3*2</f><v>60</v></c></row>' +
          "</sheetData>",
      ),
      { titulo: "Fórmulas" },
    );
    expect(html).toContain('<span class="f">=SUM(A1:A1)</span>');
    expect(html).toContain("Algunas fórmulas no traen valor guardado");
    expect(html).toContain(">60<");
    expect(html).not.toContain("=IF(A2=0");
  });

  it("dibuja las gráficas con valores actuales, respeta filas ocultas, horas y celdas vacías", async () => {
    async function libroConGrafica(filasXml: string, { rangoRef = "Lista!$B$2:$B$4", plotVisOnly = "", stylesXml = "" } = {}) {
      const zip = new JSZip();
      const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
      zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>');
      zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
      zip.file("xl/workbook.xml", `<workbook ${NS}><sheets><sheet name="Lista" sheetId="1" r:id="rId1"/></sheets></workbook>`);
      zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`);
      zip.file("xl/styles.xml", stylesXml || `<styleSheet ${NS}><fonts><font><sz val="11"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders><border/></borders><cellXfs><xf/></cellXfs></styleSheet>`);
      zip.file("xl/worksheets/sheet1.xml", `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Cap</t></is></c><c r="B1" t="inlineStr"><is><t>Valor</t></is></c></row>${filasXml}</sheetData><drawing r:id="rId1"/></worksheet>`);
      zip.file("xl/worksheets/_rels/sheet1.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
      zip.file("xl/drawings/drawing1.xml", '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="3810000" cy="2286000"/><xdr:graphicFrame><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame></xdr:oneCellAnchor></xdr:wsDr>');
      zip.file("xl/drawings/_rels/drawing1.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/chart" Target="../charts/chart1.xml"/></Relationships>`);
      zip.file("xl/charts/chart1.xml", `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:tx><c:v>Presupuesto</c:v></c:tx><c:cat><c:strRef><c:f>Lista!$A$2:$A$4</c:f><c:strCache><c:ptCount val="3"/><c:pt idx="0"><c:v>Sol</c:v></c:pt><c:pt idx="1"><c:v>Luna</c:v></c:pt><c:pt idx="2"><c:v>Mar</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>${rangoRef}</c:f><c:numCache><c:ptCount val="3"/><c:pt idx="0"><c:v>30</c:v></c:pt><c:pt idx="1"><c:v>900</c:v></c:pt><c:pt idx="2"><c:v>10</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea>${plotVisOnly}</c:chart></c:chartSpace>`);
      return zip.generateAsync({ type: "uint8array" });
    }
    const svgDe = (html: string) => Buffer.from(/image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/.exec(html)?.[1] ?? "", "base64").toString();
    const altosSvg = (svg: string) => [...svg.matchAll(/<rect [^>]*height="([\d.]+)" fill="#(?!fff)/g)].map((m) => Number(m[1]));

    // Oculta la fila 3 (Luna = 900): con plotVisOnly val="1" salen 2 barras (3:1); sin etiqueta (show_hidden_data) o con val="0" salen las 3.
    const conOculta = '<row r="2"><c r="A2" t="inlineStr"><is><t>Sol</t></is></c><c r="B2"><v>30</v></c></row><row r="3" hidden="1"><c r="A3" t="inlineStr"><is><t>Luna</t></is></c><c r="B3"><v>900</v></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>Mar</t></is></c><c r="B4"><v>10</v></c></row>';
    const oculta = svgDe(await paginaHtmlLibro(await libroConGrafica(conOculta, { plotVisOnly: '<c:plotVisOnly val="1"/>' }), { titulo: "Oculta" }));
    expect(altosSvg(oculta)).toHaveLength(2);
    expect(altosSvg(oculta)[0] / altosSvg(oculta)[1]).toBeCloseTo(3, 1);
    expect(oculta).not.toContain("Luna");
    const sinEtiqueta = svgDe(await paginaHtmlLibro(await libroConGrafica(conOculta, { plotVisOnly: "" }), { titulo: "show_hidden_data" }));
    expect(altosSvg(sinEtiqueta)).toHaveLength(3);
    const mostrandoOculta = svgDe(await paginaHtmlLibro(await libroConGrafica(conOculta, { plotVisOnly: '<c:plotVisOnly val="0"/>' }), { titulo: "Con oculta" }));
    expect(altosSvg(mostrandoOculta)).toHaveLength(3);

    // Sin copia guardada (openpyxl) con fórmula sin valor o rango largo hasta fila 900: dibuja lo que se pueda leer.
    const sinCopiaZip = await JSZip.loadAsync(
      await libroConGrafica('<row r="2"><c r="A2" t="inlineStr"><is><t>Sol</t></is></c><c r="B2"><f>1+2</f></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Luna</t></is></c><c r="B3"><v>40</v></c></row>', { rangoRef: "Lista!$B$2:$B$900" }),
    );
    const chartSinCopia = (await sinCopiaZip.file("xl/charts/chart1.xml")!.async("string"))
      .replace(/<c:numCache>.*?<\/c:numCache>/g, "")
      .replace(/<c:strCache>.*?<\/c:strCache>/g, "");
    sinCopiaZip.file("xl/charts/chart1.xml", chartSinCopia);
    const parcial = svgDe(await paginaHtmlLibro(await sinCopiaZip.generateAsync({ type: "uint8array" }), { titulo: "Parcial" }));
    expect(altosSvg(parcial)).toHaveLength(1);
    expect(parcial).not.toContain("Gráfica sin datos");

    // Duraciones [h]:mm (0.5, 1, 1.5): se grafican por su número, no como texto.
    const estilosDuracion = `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="[h]:mm"/></numFmts><fonts><font><sz val="11"/><name val="Calibri"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders><border/></borders><cellXfs><xf/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`;
    const duracion = altosSvg(svgDe(await paginaHtmlLibro(await libroConGrafica('<row r="2"><c r="A2" t="inlineStr"><is><t>Sol</t></is></c><c r="B2" s="1"><v>0.5</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Luna</t></is></c><c r="B3" s="1"><v>1</v></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>Mar</t></is></c><c r="B4" s="1"><v>1.5</v></c></row>', { stylesXml: estilosDuracion }), { titulo: "Duración" })));
    expect(duracion).toHaveLength(3);
    expect(duracion[2] / duracion[0]).toBeCloseTo(3, 1);

    // Celdas vaciadas: queda sin barras aunque numCache conserve 30, 900, 10.
    const vacia = svgDe(await paginaHtmlLibro(await libroConGrafica('<row r="2"><c r="A2" t="inlineStr"><is><t>Sol</t></is></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Luna</t></is></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>Mar</t></is></c></row>'), { titulo: "Vacía" }));
    expect(altosSvg(vacia)).toHaveLength(0);
    expect(vacia).toContain("Gráfica sin datos");

    // Fórmula sin valor guardado o referencia externa: conserva la copia guardada (3 barras).
    const sinCache = altosSvg(svgDe(await paginaHtmlLibro(await libroConGrafica('<row r="2"><c r="A2" t="inlineStr"><is><t>Sol</t></is></c><c r="B2"><v>30</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Luna</t></is></c><c r="B3"><f>B2*30</f></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>Mar</t></is></c><c r="B4"><v>10</v></c></row>'), { titulo: "Sin cache" })));
    expect(sinCache).toHaveLength(3);
    const externa = altosSvg(svgDe(await paginaHtmlLibro(await libroConGrafica(conOculta, { rangoRef: "[1]Otro!$B$2:$B$4" }), { titulo: "Externa" })));
    expect(externa).toHaveLength(3);
  });
});

describe("zoom del visor", () => {
  it("abre en 100 % y ajusta cada hoja al ancho con cortes propios", async () => {
    const html = await paginaHtmlLibro(
      await libroConFormato('<cols><col min="1" max="1" width="200" customWidth="1"/></cols><sheetData><row r="1"><c r="A1"><v>1</v></c><c r="Z1" s="4"/></row></sheetData>'),
      { titulo: "x" },
    );
    // La columna Z solo tiene relleno: se dibuja, pero no cuenta para el ajuste.
    expect(html).toContain('<th scope="col">Z</th>');
    expect(html).toMatch(/id="z100"[^>]* checked/);
    expect(html).toContain("#z50:checked~main table{zoom:0.5}");
    // 46 px de números + 1.400 de la columna + 20 de la barra.
    expect(html).toContain("@media (max-width:1465px){#zajustar:checked~main>#p0>table{zoom:0.95}}");
  });
});

describe("cuerpoMiniaturaLibro", () => {
  it("dibuja solo lo que cabe en el marco, con el formato de la hoja y sin avisos", async () => {
    const filas = Array.from({ length: 90 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}" s="1"><v>${i + 1}</v></c><c r="AD${i + 1}"><v>9</v></c></row>`).join("");
    const html = await cuerpoMiniaturaLibro(await libroConFormato(`<sheetData>${filas}</sheetData>`), { ancho: 720, alto: 400 });
    expect(html).toContain("background:#FFC000");
    expect(html).toContain("zoom:0.500");
    expect(html).toContain('<th scope="row">40</th>');
    expect(html).not.toContain('<th scope="row">41</th>');
    expect(html).not.toContain('<th scope="col">AD</th>');
    expect(html).not.toContain('class="aviso"');
  });
});

describe("paginaHtmlCsv", () => {
  it("muestra los valores como están escritos y escapa el HTML", () => {
    const html = paginaHtmlCsv("Código,Valor\n007,12.50\n<b>x</b>,1", { titulo: "x" });
    expect(html).toContain("007");
    expect(html).toContain("12.50");
    expect(html).toContain("&#60;b&#62;x&#60;/b&#62;");
  });
});

describe("aplicarTinte", () => {
  it("aclara y oscurece por luminosidad, como Excel", () => {
    expect(aplicarTinte("FFFFFF", -0.25)).toBe("BFBFBF");
    expect(aplicarTinte("000000", 0.5)).toBe("808080");
    expect(aplicarTinte("4472C4", 0)).toBe("4472C4");
  });
});
