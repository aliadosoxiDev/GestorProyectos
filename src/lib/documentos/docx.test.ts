import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { escribirDocx, parrafosDocx, repartirTexto, textoParrafos } from "./docx";

const CUERPO = `<w:body>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Ciudad,</w:t></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>……</w:t></w:r><w:r><w:t xml:space="preserve"> de 2024</w:t></w:r></w:p>
<w:p/>
<w:tbl><w:tr><w:tc><w:p><w:pPr><w:rPr><w:sz w:val="18"/></w:rPr></w:pPr></w:p></w:tc></w:tr></w:tbl>
<w:p><w:r><w:t>Identificado así:</w:t></w:r></w:p>
<w:p/>
<w:p><w:r><w:drawing><wp:inline/></w:drawing></w:r></w:p>
<w:p/>
<w:p><w:r><w:t>Firma</w:t></w:r></w:p>
</w:body>`;

async function docx() {
  const zip = new JSZip();
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="w">${CUERPO}</w:document>`);
  return zip.generateAsync({ type: "uint8array" });
}

const documentoDe = async (bytes: Uint8Array) => (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");

describe("repartirTexto", () => {
  it("conserva cada palabra en su fragmento y pone lo nuevo donde estaba el marcador", () => {
    const fragmentos = ["Ciudad,", " ", "…", " ", "de", " ", "….", ".", " ", "de 202", "4"];
    const salida = repartirTexto(fragmentos, "Ciudad, 8 de diciembre de 2026");
    expect(salida.join("")).toBe("Ciudad, 8 de diciembre de 2026");
    expect(salida[0]).toBe("Ciudad,");
    expect(salida[2]).toBe("8");
  });

  it("pone todo en el primer fragmento si el original no tenía palabras", () => {
    expect(repartirTexto(["", ""], "Nuevo")).toEqual(["Nuevo", ""]);
  });
});

describe("parrafosDocx y escribirDocx", () => {
  it("lista los párrafos con texto, las celdas, las imágenes y el vacío tras dos puntos, sin los demás vacíos", async () => {
    const lista = await parrafosDocx(await docx());
    expect(lista.map((p) => p.indice)).toEqual([0, 2, 3, 4, 5, 7]);
    const texto = textoParrafos(lista);
    expect(texto).toContain("[2] (celda) (vacío)");
    expect(texto).toContain("[4] (vacío)");
    expect(texto).toContain("[5] (imagen del modelo) (vacío)");
  });

  it("reemplaza la imagen del modelo por texto", async () => {
    const { bytes } = await escribirDocx(await docx(), [{ parrafo: 5, texto: "Proyecto de Pereira" }]);
    const xml = await documentoDe(bytes);
    expect(xml).not.toContain("<w:drawing>");
    expect(xml).toContain('<w:t xml:space="preserve">Proyecto de Pereira</w:t>');
  });

  it("reemplaza el marcador conservando el formato del resto y llena una celda vacía con la letra del párrafo", async () => {
    const { bytes, aplicados } = await escribirDocx(await docx(), [
      { parrafo: 0, texto: "Ciudad, Pereira de 2026" },
      { parrafo: 2, texto: "Línea A & B" },
      { parrafo: 99, texto: "no existe" },
    ]);
    expect(aplicados).toBe(2);
    const xml = await documentoDe(bytes);
    expect(xml).toContain('<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Ciudad,</w:t>');
    expect(xml).toContain('<w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">Pereira</w:t>');
    expect(xml).toContain('<w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">Línea A &amp; B</w:t></w:r>');
    expect((await parrafosDocx(bytes)).map((p) => p.texto)).toEqual(["Ciudad, Pereira de 2026", "Línea A & B", "Identificado así:", "", "", "Firma"]);
  });
});
