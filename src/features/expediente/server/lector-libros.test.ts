import "server-only";
import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { encabezadosDelLibro, hojasParaPandas } from "@/lib/libros";
import { herramientaCodigo } from "./herramienta-codigo";
import { hojasDeLibro } from "./lector-libros";
import type { Taller } from "./taller-codigo";

const ejecutarPython = vi.hoisted(() => vi.fn());
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/lib/codigo/ejecutor", () => ({ ejecutarPython, LIMITE_SEGUNDOS: 60, SandboxNoDisponibleError: class extends Error {} }));

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

async function xlsxDePrueba(sheetXml: string, nombre = "Sedes") {
  const zip = new JSZip();
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `<workbook ${NS}><sheets><sheet name="${nombre}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", `<worksheet ${NS}><sheetData>${sheetXml}</sheetData></worksheet>`);
  return zip.generateAsync({ type: "uint8array" });
}

describe("hojasDeLibro y avisos en ejecutarCodigo", () => {
  it("lee fórmulas sin valor guardado (sheetStubs) y desplazamiento de columna", async () => {
    const bytes = await xlsxDePrueba(
      '<row r="2"><c r="B2" t="inlineStr"><is><t>Sede</t></is></c><c r="C2" t="inlineStr"><is><t>Matrícula</t></is></c></row>' +
      '<row r="3"><c r="B3" t="inlineStr"><is><t>A</t></is></c><c r="C3" t="inlineStr"><is><t>200</t></is></c></row>' +
      '<row r="4"><c r="B4" t="inlineStr"><is><t>B</t></is></c><c r="C4" t="inlineStr"><is><t>300</t></is></c></row>' +
      '<row r="5"><c r="B5" t="inlineStr"><is><t>Total</t></is></c><c r="C5"><f>SUM(C3:C4)</f></c></row>',
    );
    const hojas = hojasDeLibro(bytes);
    const [enc] = encabezadosDelLibro(hojas);
    expect(enc.numerosComoTexto?.[0]).toContain("Matrícula (C): 2 de 2 números están como texto");
    expect(enc.numerosComoTexto?.[0]).toContain("La fórmula C5 usa esta columna y no toma esos textos");
    expect(hojasParaPandas(hojas)[0].numerosComoTexto).toEqual(enc.numerosComoTexto);
  });

  it("entrega avisosLectura en ejecutarCodigo al terminar bien, una sola vez por archivo, y avisa si no puede leerlo", async () => {
    const bytes = await xlsxDePrueba(
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Sede</t></is></c><c r="B1" t="inlineStr"><is><t>Matrícula</t></is></c></row>' +
      '<row r="2"><c r="A2" t="inlineStr"><is><t>A</t></is></c><c r="B2"><v>918</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>B</t></is></c><c r="B3" t="inlineStr"><is><t>1.187</t></is></c></row>' +
      '<row r="4"><c r="A4" t="inlineStr"><is><t>C</t></is></c><c r="B4" t="inlineStr"><is><t>14</t></is></c></row>' +
      '<row r="5"><c r="A5" t="inlineStr"><is><t>Subtotal</t></is></c><c r="B5"><f>SUM(B2:B4)</f></c></row>',
    );
    const docs = [
      { id: "1", nombre: "Matriz.xlsx", storagePath: "p/1", versionId: "v1", tamanoBytes: bytes.length },
      { id: "2", nombre: "Cifrado.xlsx", storagePath: "p/2", versionId: "v2", tamanoBytes: 10 },
    ] as unknown as Taller["documentos"];
    const taller: Taller = {
      documentos: docs,
      expediente: { buscables: [], sinTexto: [], textos: async () => [], leer: async () => null },
      entregaArchivos: false,
      original: async (ruta) => (ruta === "p/1" ? bytes : new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])),
      buscar: (n) => ({ doc: docs.find((d) => d.nombre === n)! }),
      cronogramas: new Map(),
      alAbrirLibro: () => {},
      previos: [],
      recordar: () => {},
      entregarRevisado: async () => ({ generados: [], porRevisar: [], graves: [] }),
    };
    ejecutarPython.mockResolvedValue({ estado: "ok", salida: "ok", error: "", archivos: [], omitidos: [] });
    const tool = herramientaCodigo(taller);
    const llamar = (archivos: string[]) => tool.execute!({ proposito: "leer", archivos, codigo: "print(1)" }, { toolCallId: "1", messages: [] } as never);

    const primera = await llamar(["Matriz.xlsx"]);
    expect(primera).toMatchObject({ avisosLectura: [expect.stringMatching(/Matriz\.xlsx.*B5/), expect.stringContaining("isinstance(v, str)")] });
    const segunda = await llamar(["Matriz.xlsx"]);
    expect(segunda).not.toHaveProperty("avisosLectura");
    const cifrado = await llamar(["Cifrado.xlsx"]);
    expect(cifrado).toMatchObject({ avisosLectura: [expect.stringContaining("no se pudo revisar")] });
  });
});
