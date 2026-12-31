import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { hojasConColor } from "./hojas-con-color";

it("lee el texto y el color de cada celda", () => {
  const [hoja] = hojasConColor(readFileSync(path.resolve("test/archivos/cronograma.xlsx")));
  expect(hoja.nombre).toBe("Cronograma");
  expect(hoja.filas[1]).toEqual([
    { texto: "1.1", color: null },
    { texto: "Contrato fiducia", color: null },
    { texto: "", color: "44546A" },
    { texto: "", color: "44546A" },
    { texto: "", color: null },
  ]);
});

it("en unas celdas unidas, todas llevan el color de la primera", async () => {
  // openpyxl solo le deja el relleno a la primera al guardar, y el control creía que la barra se había borrado.
  const zip = await JSZip.loadAsync(readFileSync(path.resolve("test/archivos/cronograma.xlsx")));
  const ruta = "xl/worksheets/sheet1.xml";
  const xml = await zip.file(ruta)!.async("string");
  zip.file(ruta, xml.replace('<c r="D2" s="1" t="n" />', '<c r="D2" />').replace("</sheetData>", '</sheetData><mergeCells count="1"><mergeCell ref="C2:D2" /></mergeCells>'));
  const [hoja] = hojasConColor(await zip.generateAsync({ type: "uint8array" }));
  expect(hoja.filas[1].map((c) => c.color)).toEqual([null, null, "44546A", "44546A", null]);
});
