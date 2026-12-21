import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { paginaHtmlDocx } from "./vista-docx";

describe("vista-docx", () => {
  it("renderiza documentos guardados por Microsoft Word con estilos, fuentes y alineación originales", async () => {
    const ruta = path.resolve(import.meta.dirname, "../../../test/archivos/certificado-precios-unitarios.docx");
    const bytes = new Uint8Array(await readFile(ruta));
    const html = await paginaHtmlDocx(bytes, { titulo: "certificado-precios-unitarios.docx" });

    expect(html).toContain("PALESTINA");
    expect(html).toContain("CERTIFICA");
    expect(html).toContain("SECRETARIO DE PLANEACIÓN");
    expect(html).toContain("Arial Narrow");
    expect(html).toContain("text-align:center");
    expect(html).toContain("text-align:justify");
  });

  it("soporta celdas combinadas (gridSpan y vMerge), listas de numbering.xml, controles SDT, cambios y orientación horizontal", async () => {
    const zip = new JSZip();
    zip.file(
      "_rels/.rels",
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    zip.file(
      "word/numbering.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="\uF0B7"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>' +
        '<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>' +
        '<w:num w:numId="10"><w:abstractNumId w:val="1"/></w:num>' +
        '<w:num w:numId="20"><w:abstractNumId w:val="2"/></w:num>' +
        "</w:numbering>",
    );
    zip.file(
      "word/footnotes.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:footnote w:type="separator" w:id="0"><w:p/></w:footnote>' +
        '<w:footnote w:id="2"><w:p><w:r><w:t>Fuente: SECOP II vigencia 2026.</w:t></w:r></w:p></w:footnote>' +
        "</w:footnotes>",
    );
    zip.file(
      "word/document.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:sdt><w:sdtContent><w:p><w:r><w:t>Campo diligenciado en plantilla ART</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p></w:sdtContent></w:sdt>' +
        '<w:p><w:ins><w:r><w:t>Texto aprobado</w:t></w:r></w:ins><w:del><w:r><w:delText>Texto descartado</w:delText></w:r></w:del></w:p>' +
        '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr><w:r><w:t>Viñeta limpia sin glifo privado</w:t></w:r></w:p>' +
        '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="20"/></w:numPr></w:pPr><w:r><w:t>Capítulo primero</w:t></w:r></w:p>' +
        '<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>' +
        '<w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>Componente</w:t></w:r></w:p></w:tc>' +
        '<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Detalle combinado</w:t></w:r></w:p></w:tc></w:tr>' +
        '<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>' +
        '<w:tc><w:p><w:r><w:t>Subcelda A</w:t></w:r></w:p></w:tc>' +
        '<w:tc><w:p><w:r><w:t>Subcelda B</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840" w:orient="landscape"/></w:sectPr>' +
        "</w:body></w:document>",
    );

    const bytes = await zip.generateAsync({ type: "uint8array" });
    const html = await paginaHtmlDocx(bytes, { titulo: "matriz.docx" });

    expect(html).toContain("Campo diligenciado en plantilla ART");
    expect(html).toContain("Texto aprobado");
    expect(html).not.toContain("Texto descartado");
    expect(html).toContain(">•<");
    expect(html).not.toContain("\uF0B7");
    expect(html).toContain(">I.<");
    expect(html).toContain('colspan="2"');
    expect(html).toContain('rowspan="2"');
    expect(html).toContain("Fuente: SECOP II vigencia 2026.");
    // Orientación horizontal: ancho de 15840 dxa = 1056 px.
    expect(html).toContain("width:calc(1056 * var(--u))");
  });
});
