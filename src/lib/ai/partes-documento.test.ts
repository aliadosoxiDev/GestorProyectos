import { readFile } from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  aPartes,
  errorDeContexto,
  ExpedienteDemasiadoGrandeError,
  recortarTexto,
  resumirCsv,
} from "./partes-documento";
import { MIME_EXCEL, MIME_WORD } from "./texto-office";

const textoDe = (partes: Awaited<ReturnType<typeof aPartes>>) => (partes[1] as { text: string }).text;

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

  it("marca como no legible un Word dañado sin tumbar el expediente", async () => {
    const partes = await aPartes({ nombre: "dts.docx", mimeType: MIME_WORD, contenido: new Uint8Array([1, 2, 3]) });
    expect(textoDe(partes)).toContain("no se pudo leer");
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
