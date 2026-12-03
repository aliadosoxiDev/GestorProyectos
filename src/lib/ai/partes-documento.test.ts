import { readFile } from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  errorDeContexto,
  ExpedienteDemasiadoGrandeError,
  partesDeExpediente,
  recortarTexto,
  resumirCsv,
  type DocumentoEntrada,
  type Presupuesto,
} from "./partes-documento";
import { MIME_EXCEL, MIME_WORD } from "./texto-office";

const CLAUDE: Presupuesto = { maxTokens: 500_000, maxPaginasArchivo: 500, maxBytesArchivo: 22 * 1024 * 1024, pdfComoArchivo: true };

/** Partes de un solo documento con un presupuesto holgado. */
const aPartes = (doc: DocumentoEntrada) => partesDeExpediente([doc], CLAUDE, "una prueba");
const textoDe = (partes: Awaited<ReturnType<typeof aPartes>>) => (partes[1] as { text: string }).text;

/**
 * PDF mínimo con una página por texto. pdf.js reconstruye la tabla xref que
 * falta. El texto se parte en líneas de 100 caracteres: pdf.js descarta lo que
 * se sale de la página.
 */
function pdf(paginas: string[]): DocumentoEntrada {
  const objetos = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const kids: string[] = [];
  for (const texto of paginas) {
    const lineas = texto.match(/.{1,100}/g) ?? [];
    const contenido = `BT /F1 10 Tf 20 750 Td ${lineas.map((l) => `(${l}) Tj 0 -12 Td`).join(" ")} ET`;
    const n = objetos.length + 1;
    kids.push(`${n} 0 R`);
    objetos.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${n + 1} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`,
      `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    );
  }
  objetos[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${paginas.length} >>`;
  const cuerpo = objetos.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj`).join("\n");
  return {
    nombre: "documento.pdf",
    mimeType: "application/pdf",
    contenido: new TextEncoder().encode(`%PDF-1.4\n${cuerpo}\ntrailer << /Root 1 0 R >>\n%%EOF`),
  };
}

const parrafo = (i: number) => `Pagina ${i} ` + "requisito habilitante del proyecto ".repeat(4);
const txt = (nombre: string, caracteres: number): DocumentoEntrada => ({
  nombre,
  mimeType: "text/plain",
  contenido: new TextEncoder().encode("linea de texto del expediente\n".repeat(Math.ceil(caracteres / 30))),
});

describe("recortarTexto", () => {
  it("deja intacto un texto corto", () => {
    expect(recortarTexto("a,b\n1,2", 100)).toBe("a,b\n1,2");
  });

  it("corta en un salto de línea y avisa cuánto se mostró", () => {
    const texto = Array.from({ length: 100 }, (_, i) => `fila ${i}`).join("\n");
    const recortado = recortarTexto(texto, 50);
    const [contenido] = recortado.split("\n[Documento");
    expect(contenido.startsWith("fila 0\nfila 1")).toBe(true);
    expect(contenido.endsWith("\n")).toBe(false);
    expect(recortado).toMatch(/Documento recortado: se muestran \d+ de 100 líneas/);
  });
});

describe("resumirCsv", () => {
  it("deja completo un CSV con pocas filas", () => {
    expect(resumirCsv("a,b\n1,2\n3,4\n")).toBe("a,b\n1,2\n3,4");
  });

  it("resume un CSV largo con conteo, columnas y muestra", () => {
    const csv = "codigo;nombre;valor\r\n" + Array.from({ length: 5000 }, (_, i) => `${i};x;1`).join("\r\n");
    const resumen = resumirCsv(csv, 3);
    expect(resumen).toContain("5.000 filas de datos y 3 columnas (codigo, nombre, valor)");
    expect(resumen).toContain("codigo;nombre;valor\n0;x;1\n1;x;1\n2;x;1");
    expect(resumen).not.toContain("3;x;1");
  });
});

describe("aPartes", () => {
  it("resume un CSV aunque llegue con otro tipo MIME", async () => {
    const csv = "col\n" + "1234567890\n".repeat(200_000);
    const partes = await aPartes({
      nombre: "datos.CSV",
      mimeType: "application/vnd.ms-excel",
      contenido: new TextEncoder().encode(csv),
    });
    expect(textoDe(partes)).toContain("200.000 filas de datos");
    expect(textoDe(partes).length).toBeLessThan(2_000);
  });

  it("recorta un TXT enorme", async () => {
    const txt = "línea de texto\n".repeat(100_000);
    const partes = await aPartes({ nombre: "notas.txt", mimeType: "text/plain", contenido: new TextEncoder().encode(txt) });
    expect(textoDe(partes).length).toBeLessThan(51_000);
    expect(textoDe(partes)).toContain("Documento recortado");
  });
});

describe("aPartes con Office", () => {
  it("lee un Excel como texto", async () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.aoa_to_sheet([
        ["Actividad", "Valor"],
        ["Excavación", 1500000],
      ]),
      "Presupuesto",
    );
    const contenido = new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" }));
    const partes = await aPartes({ nombre: "presupuesto.xlsx", mimeType: MIME_EXCEL, contenido });
    expect(textoDe(partes)).toBe("## Hoja: Presupuesto\nActividad | Valor\nExcavación | 1500000");
  });

  it("marca con ■ las semanas con color de un cronograma", async () => {
    // Generado con openpyxl: SheetJS no escribe colores de relleno.
    const contenido = new Uint8Array(await readFile(path.join(process.cwd(), "test/archivos/cronograma.xlsx")));
    const partes = await aPartes({ nombre: "cronograma.xlsx", mimeType: MIME_EXCEL, contenido });
    const texto = textoDe(partes);
    expect(texto).toContain("1.1 | Contrato fiducia | ■ | ■\n1.2 | Depósito |  |  | ■");
    // La franja de color sin texto no se marca.
    expect(texto).not.toMatch(/^■ \| ■/m);
  });

  it("de un catálogo con columna de selección deja solo las filas marcadas", async () => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.aoa_to_sheet([
        ["Indicadores de gestión"],
        ["Código", "Nombre", "Seleccionar con una X el indicador a usar"],
        ["0700G194", "Docentes que participan", null],
        ["1500G050", "Días de atención del PAE", "X"],
        ["0900G107", "Hectáreas monitoreadas", null],
      ]),
      "Indicadores",
    );
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.aoa_to_sheet([
        ["Seleccione el municipio", "Rionegro"],
        ["Población", 1200],
      ]),
      "Localización",
    );
    const contenido = new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" }));
    const texto = textoDe(await aPartes({ nombre: "mga.xlsx", mimeType: MIME_EXCEL, contenido }));
    expect(texto).toContain("Código | Nombre | Seleccionar con una X el indicador a usar\n1500G050 | Días de atención del PAE | X");
    expect(texto).not.toContain("0700G194");
    expect(texto).toContain("Se omitieron 2 filas del catálogo");
    // Un rótulo "Seleccione..." sin X es un formulario: no oculta filas.
    expect(texto).toContain("Seleccione el municipio | Rionegro\nPoblación | 1200");
  });

  it("marca como no legible un Word dañado sin tumbar el expediente", async () => {
    const partes = await aPartes({ nombre: "dts.docx", mimeType: MIME_WORD, contenido: new Uint8Array([1, 2, 3]) });
    expect(textoDe(partes)).toContain("no se pudo leer");
  });
});

describe("partesDeExpediente con PDF", () => {
  it("manda el PDF como archivo si cabe", async () => {
    const partes = await aPartes(pdf([parrafo(1), parrafo(2)]));
    expect(partes[0]).toMatchObject({ type: "text", text: expect.stringContaining("2 páginas") });
    expect(partes[1]).toMatchObject({ type: "file", mediaType: "application/pdf" });
  });

  it("pasa a texto el PDF que no cabe como archivo, con marcas de página", async () => {
    const partes = await partesDeExpediente([pdf([parrafo(1), parrafo(2)])], { ...CLAUDE, maxPaginasArchivo: 1 }, "una prueba");
    const texto = textoDe(partes);
    expect(texto).toContain("texto extraído del PDF");
    expect(texto).toContain("[Página 1]\nPagina 1 requisito");
    expect(texto).toContain("[Página 2]");
  });

  it("manda completo el texto de un PDF largo si cabe en el presupuesto", async () => {
    // 80 páginas de unos 4.000 caracteres: más que el viejo tope fijo de 300.000.
    const paginas = Array.from({ length: 80 }, (_, i) => `Pagina ${i + 1} ` + "requisito habilitante del proyecto ".repeat(115));
    const partes = await partesDeExpediente([pdf(paginas)], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    const texto = textoDe(partes);
    expect(texto.length).toBeGreaterThan(300_000);
    expect(texto).toContain("[Página 80]");
    expect(texto).not.toContain("recortado");
  });

  it("con un modelo que no lee PDF siempre manda el texto", async () => {
    const partes = await partesDeExpediente([pdf([parrafo(1)])], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    expect(partes[1].type).toBe("text");
  });

  it("no pasa a texto un PDF escaneado y avisa si no cabe", async () => {
    const escaneado = pdf(["", ""]);
    await expect(partesDeExpediente([escaneado], { ...CLAUDE, maxPaginasArchivo: 1 }, "una prueba")).rejects.toThrow(
      /PDF escaneados o imágenes suman 2 páginas/,
    );
    const local = await partesDeExpediente([escaneado], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    expect(textoDe(local)).toContain("PDF escaneado");
  });
});

describe("partesDeExpediente con presupuesto", () => {
  it("deja completos los documentos cortos y recorta los largos al mismo tope", async () => {
    const presupuesto = { ...CLAUDE, maxTokens: 12_000 };
    const partes = await partesDeExpediente(
      [txt("corto.txt", 3_000), txt("largo1.txt", 45_000), txt("largo2.txt", 45_000)],
      presupuesto,
      "una prueba",
    );
    const [corto, largo1, largo2] = [1, 3, 5].map((i) => (partes[i] as { text: string }).text);
    expect(corto).not.toContain("recortado");
    expect(largo1).toContain("Documento recortado");
    expect(largo2).toContain("Documento recortado");
    const tokens = (corto.length + largo1.length + largo2.length) / 3;
    expect(tokens).toBeLessThanOrEqual(12_000 + 200);
    expect(Math.abs(largo1.length - largo2.length)).toBeLessThan(100);
  });

  it("rechaza antes de llamar al modelo si ni recortando cabe", async () => {
    const docs = Array.from({ length: 10 }, (_, i) => txt(`doc${i}.txt`, 30_000));
    const err = await partesDeExpediente(docs, { ...CLAUDE, maxTokens: 10_000 }, "el chat").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExpedienteDemasiadoGrandeError);
    expect((err as Error).message).toMatch(/no cabe en el chat.*Quita o divide doc/);
  });
});

describe("errorDeContexto", () => {
  it("traduce el error de ventana de contexto", () => {
    const err = errorDeContexto(
      new Error("prompt exceeds the context window: 907916 tokens > 167920 maximum input tokens"),
      "una evaluación",
    );
    expect(err).toBeInstanceOf(ExpedienteDemasiadoGrandeError);
    expect(err?.message).toContain("no cabe en una evaluación");
  });

  it("ignora otros errores", () => {
    expect(errorDeContexto(new Error("rate limit"), "el chat")).toBeNull();
  });
});
