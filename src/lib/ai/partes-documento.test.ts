import { readFile } from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vitest";
import { extraerTexto } from "@/lib/documentos/extraer-texto";
import {
  errorDeContexto,
  ExpedienteDemasiadoGrandeError,
  partesDeExpediente,
  type DocumentoEntrada,
  type Presupuesto,
} from "./partes-documento";
import { recortarTexto } from "@/lib/documentos/recortar-texto";
import { resumirCsv } from "@/lib/documentos/resumir-csv";
import { MIME_POR_EXTENSION_HOJA } from "@/lib/hojas-calculo";
import { MIME_EXCEL, MIME_WORD } from "@/lib/documentos/texto-office";

// El OCR llama a Claude: por defecto no está disponible, y cada prueba que lo usa lo enciende.
const ocr = vi.hoisted(() => ({
  ocrDisponible: vi.fn(() => false),
  transcribirPdf: vi.fn(async (_contenido: Uint8Array, paginas: number) =>
    Array.from({ length: paginas }, (_, i) => `[Página ${i + 1}]\nCertificado de disponibilidad presupuestal`).join("\n\n"),
  ),
  transcribirImagen: vi.fn(async () => "Acta de vecindad firmada por la comunidad"),
}));
vi.mock("@/lib/ai/ocr", () => ocr);

/** Un archivo como llega de Storage. */
type Archivo = { nombre: string; mimeType: string; contenido: Uint8Array };

/** Lo que arman el chat y el evaluador: el texto extraído y una descarga que se puede espiar. */
const entrada = async (a: Archivo): Promise<DocumentoEntrada> => ({
  nombre: a.nombre,
  mimeType: a.mimeType,
  tamanoBytes: a.contenido.byteLength,
  extraido: await extraerTexto(a),
  descargar: vi.fn(async () => a.contenido),
});

const armar = async (archivos: Archivo[], presupuesto: Presupuesto, uso: string) =>
  (await partesDeExpediente(await Promise.all(archivos.map(entrada)), presupuesto, uso)).partes;

const CLAUDE: Presupuesto = { maxTokens: 500_000, maxPaginasArchivo: 500, maxBytesArchivo: 22 * 1024 * 1024, pdfComoArchivo: true };

/** Partes de un solo documento con un presupuesto holgado. */
const aPartes = (doc: Archivo) => armar([doc], CLAUDE, "una prueba");
const textoDe = (partes: Awaited<ReturnType<typeof aPartes>>) => (partes[1] as { text: string }).text;

/**
 * PDF mínimo con una página por texto. pdf.js reconstruye la tabla xref que
 * falta. El texto se parte en líneas de 100 caracteres: pdf.js descarta lo que
 * se sale de la página.
 */
function pdf(paginas: string[]): Archivo {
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
const txt = (nombre: string, caracteres: number): Archivo => ({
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

  it.each(["xlsb", "xlsm", "xls", "ods"] as const)("lee el texto de un .%s", async (formato) => {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Actividad", "Valor"], ["Excavación", 1500000]]), "Presupuesto");
    const bookType = formato === "xls" ? "biff8" : formato;
    const contenido = new Uint8Array(XLSX.write(libro, { type: "array", bookType }));
    const partes = await aPartes({ nombre: `presupuesto.${formato}`, mimeType: MIME_POR_EXTENSION_HOJA[formato], contenido });
    expect(textoDe(partes)).toContain("Excavación | 1500000");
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
    const partes = await armar([pdf([parrafo(1), parrafo(2)])], { ...CLAUDE, maxPaginasArchivo: 1 }, "una prueba");
    const texto = textoDe(partes);
    expect(texto).toContain("texto extraído del PDF");
    expect(texto).toContain("[Página 1]\nPagina 1 requisito");
    expect(texto).toContain("[Página 2]");
  });

  it("manda completo el texto de un PDF largo si cabe en el presupuesto", async () => {
    // 80 páginas de unos 4.000 caracteres: más que el viejo tope fijo de 300.000.
    const paginas = Array.from({ length: 80 }, (_, i) => `Pagina ${i + 1} ` + "requisito habilitante del proyecto ".repeat(115));
    const partes = await armar([pdf(paginas)], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    const texto = textoDe(partes);
    expect(texto.length).toBeGreaterThan(300_000);
    expect(texto).toContain("[Página 80]");
    expect(texto).not.toContain("recortado");
  });

  it("con un modelo que no lee PDF siempre manda el texto", async () => {
    const partes = await armar([pdf([parrafo(1)])], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    expect(partes[1].type).toBe("text");
  });

  it("no pasa a texto un PDF escaneado y avisa si no cabe", async () => {
    const escaneado = pdf(["", ""]);
    await expect(armar([escaneado], { ...CLAUDE, maxPaginasArchivo: 1 }, "una prueba")).rejects.toThrow(
      /PDF escaneados o imágenes suman 2 páginas/,
    );
    const local = await armar([escaneado], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    expect(textoDe(local)).toContain("PDF escaneado");
  });
});

describe("partesDeExpediente con texto ya extraído", () => {
  it("solo descarga lo que va como archivo", async () => {
    const [doc, notas] = await Promise.all([entrada(pdf([parrafo(1)])), entrada(txt("notas.txt", 100))]);
    const { partes: resultado } = await partesDeExpediente([doc, notas], CLAUDE, "una prueba");
    expect(resultado[1]).toMatchObject({ type: "file" });
    expect(doc.descargar).toHaveBeenCalledOnce();
    expect(notas.descargar).not.toHaveBeenCalled();
  });

  it("no descarga un PDF que pasa a texto", async () => {
    const doc = await entrada(pdf([parrafo(1)]));
    await partesDeExpediente([doc], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
    expect(doc.descargar).not.toHaveBeenCalled();
  });

  it("manda como archivo un PDF dañado y estima sus páginas por peso", async () => {
    const doc: DocumentoEntrada = {
      nombre: "roto.pdf",
      mimeType: "application/pdf",
      tamanoBytes: 250_000,
      extraido: { estado: "danado", paginas: 0, texto: null },
      descargar: async () => new Uint8Array([1]),
    };
    const { partes: resultado } = await partesDeExpediente([doc], CLAUDE, "una prueba");
    expect(resultado[0]).toMatchObject({ text: expect.stringContaining("3 páginas") });
    expect(resultado[1]).toMatchObject({ type: "file" });
  });
});

describe("extraerTexto", () => {
  it("quita el carácter NUL, que Postgres no guarda", async () => {
    const t = await extraerTexto({ nombre: "a.txt", mimeType: "text/plain", contenido: new TextEncoder().encode("a\u0000b") });
    expect(t).toEqual({ estado: "texto", paginas: 0, texto: "ab" });
  });

  it("distingue escaneado, imagen, formato no legible y dañado", async () => {
    const vacio = pdf(["", ""]);
    expect(await extraerTexto(vacio)).toEqual({ estado: "sin_texto", paginas: 2, texto: null });
    const imagen = { nombre: "a.png", mimeType: "image/png", contenido: new Uint8Array([1]) };
    expect((await extraerTexto(imagen)).estado).toBe("sin_texto");
    const zip = { nombre: "a.zip", mimeType: "application/zip", contenido: new Uint8Array([1]) };
    expect((await extraerTexto(zip)).estado).toBe("no_legible");
    const word = { nombre: "a.docx", mimeType: MIME_WORD, contenido: new Uint8Array([1, 2, 3]) };
    expect((await extraerTexto(word)).estado).toBe("danado");
  });

  it("transcribe con OCR los escaneos y las imágenes si está disponible", async () => {
    ocr.ocrDisponible.mockReturnValue(true);
    try {
      const escaneado = await extraerTexto(pdf(["", ""]));
      expect(escaneado).toMatchObject({ estado: "texto", paginas: 2 });
      expect(escaneado.texto).toContain("[Página 2]");
      const imagen = await extraerTexto({ nombre: "a.png", mimeType: "image/png", contenido: new Uint8Array([1]) });
      expect(imagen).toMatchObject({ estado: "texto", texto: "Acta de vecindad firmada por la comunidad" });

      // Sin lectura de archivos, la imagen va como su transcripción.
      const imagenEntrada = { nombre: "acta.png", mimeType: "image/png", contenido: new Uint8Array([1]) };
      const partes = await armar([imagenEntrada], { ...CLAUDE, pdfComoArchivo: false }, "una prueba");
      expect(textoDe(partes)).toContain("Imagen transcrita por OCR");
      expect(textoDe(partes)).toContain("Acta de vecindad");
    } finally {
      ocr.ocrDisponible.mockReturnValue(false);
    }
  });

  it("deja sin texto el escaneo si el OCR falla", async () => {
    ocr.ocrDisponible.mockReturnValue(true);
    ocr.transcribirPdf.mockRejectedValueOnce(new Error("HTTP 529"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    try {
      expect(await extraerTexto(pdf(["", ""]))).toEqual({ estado: "sin_texto", paginas: 2, texto: null });
    } finally {
      ocr.ocrDisponible.mockReturnValue(false);
    }
  });
});

describe("partesDeExpediente con presupuesto", () => {
  it("deja completos los documentos cortos y recorta los largos al mismo tope", async () => {
    const presupuesto = { ...CLAUDE, maxTokens: 12_000 };
    const partes = await armar(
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

  it("deja de leer los más pesados si el reparto queda bajo el mínimo por documento", async () => {
    const docs = await Promise.all([
      entrada(txt("manual.txt", 600_000)),
      entrada(txt("anexo.txt", 300_000)),
      entrada(txt("carta.txt", 3_000)),
      entrada(txt("certificado.txt", 3_000)),
    ]);
    // Sin el manual, al anexo le quedarían unos 1.400 tokens: menos del mínimo.
    const { partes, omitidos } = await partesDeExpediente(docs, { ...CLAUDE, maxTokens: 3_500 }, "el chat");

    expect(omitidos).toEqual(["manual.txt", "anexo.txt"]);
    const textos = partes.map((p) => (p as { text: string }).text);
    expect(textos[1]).toContain("no leído");
    expect(textos[3]).toContain("no leído");
    expect(textos[5]).not.toContain("recortado");
    expect(textos[7]).not.toContain("recortado");
  });

  it("omite lo mínimo: los demás quedan recortados al mismo tope", async () => {
    const docs = await Promise.all(Array.from({ length: 10 }, (_, i) => entrada(txt(`doc${i}.txt`, 30_000))));
    const { partes, omitidos } = await partesDeExpediente(docs, { ...CLAUDE, maxTokens: 10_000 }, "el chat");

    expect(omitidos.length).toBeGreaterThan(0);
    expect(omitidos.length).toBeLessThan(10);
    const leidos = partes.map((p) => (p as { text: string }).text).filter((t) => t.includes("recortado"));
    expect(leidos).toHaveLength(10 - omitidos.length);
    // Los encabezados y las notas de recorte no entran en el reparto.
    const tokens = partes.reduce((acc, p) => acc + (p as { text: string }).text.length, 0) / 3;
    expect(tokens).toBeLessThanOrEqual(10_000 + 600);
  });

  it("rechaza antes de llamar al modelo si ni omitiendo cabe", async () => {
    const docs = Array.from({ length: 10 }, (_, i) => txt(`doc${i}.txt`, 30_000));
    const err = await armar(docs, { ...CLAUDE, maxTokens: 100 }, "el chat").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExpedienteDemasiadoGrandeError);
    expect((err as Error).message).toMatch(/no cabe en el chat.*Quita o divide doc/);
  });
});

describe("partesDeExpediente con documentos de la biblioteca", () => {
  it("no manda ni descarga un documento de referencia y avisa qué es", async () => {
    const doc = { ...(await entrada(pdf([parrafo(1)]))), referencia: "Manual Operativo, versión 6" };
    const { partes, omitidos } = await partesDeExpediente([doc], CLAUDE, "una prueba");

    expect(partes).toHaveLength(2);
    expect((partes[1] as { text: string }).text).toMatch(/biblioteca de referencia \(Manual Operativo, versión 6\)/);
    expect(doc.descargar).not.toHaveBeenCalled();
    expect(omitidos).toEqual([]);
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

describe("cobertura en la evaluación", () => {
  const presupuesto = { ...CLAUDE, pdfComoArchivo: false, maxTokens: 300_000, minimoSecundario: 1_000 };

  it("incluye muestras de los 222 documentos y reserva más texto al documento técnico", async () => {
    const anexo = await entrada(txt("encuesta.txt", 12_000));
    const central = { ...await entrada(txt("DTS.txt", 45_000)), prioritario: true };
    const docs = [central, ...Array.from({ length: 221 }, () => anexo)];
    const { cobertura, partes, omitidos } = await partesDeExpediente(docs, presupuesto, "una evaluación");
    expect(omitidos).toEqual([]);
    expect(cobertura).toEqual(Array(222).fill("recortado"));
    expect((partes[1] as { text: string }).text.length).toBeGreaterThan(5900);
    expect((partes[3] as { text: string }).text.length).toBeLessThan(4500);
    const menor = await partesDeExpediente(docs, { ...presupuesto, maxTokens: 200_000 }, "una evaluación");
    expect(menor.cobertura[0]).toBe("recortado");
    expect(menor.omitidos.length).toBeGreaterThan(0);
  });

  it("distingue una imagen sin OCR, una referencia y un texto del mismo nombre", async () => {
    const imagen = await entrada({ nombre: "foto.png", mimeType: "image/png", contenido: new Uint8Array([1]) });
    const doc = await entrada(txt("acta.txt", 300));
    const { cobertura } = await partesDeExpediente([imagen, { ...doc, referencia: "Manual" }, doc], presupuesto, "una evaluación");
    expect(cobertura).toEqual(["sin_texto", "referencia", "texto"]);
    expect(imagen.descargar).not.toHaveBeenCalled();
  });
});

it("recupera evidencia del final por requisito dentro del mismo tope y mantiene la ubicación", async () => {
  const doc = await entrada(txt("estudio.txt", 20_000));
  doc.extraido.texto = "Diagnóstico inicial\n" + "antecedentes ".repeat(2000) + "\n[Página 87]\nEl plazo de interventoría es de 14 meses.";
  const presupuesto = { ...CLAUDE, pdfComoArchivo: false, maxTokens: 2200 };
  const consultas = [{ codigo: "R12", consulta: "plazo de interventoría" }];
  const { partes, cobertura } = await partesDeExpediente([doc], presupuesto, "prueba", consultas);
  const contenido = (partes[1] as { text: string }).text;
  expect(cobertura).toEqual(["recortado"]);
  expect(contenido).toContain("Diagnóstico inicial");
  expect(contenido).toContain("R12, página 87");
  expect(contenido).toContain("14 meses");
  expect(contenido.length).toBeLessThanOrEqual(6600);
  const sinCoincidencia = await partesDeExpediente([doc], presupuesto, "prueba", [{ codigo: "R13", consulta: "fiducia" }]);
  expect(sinCoincidencia.partes).toEqual((await partesDeExpediente([doc], presupuesto, "prueba")).partes);
});
