import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { escribirCeldaXml, escribirXlsx } from "@/lib/documentos/escribir-xlsx";
import { filtrarEscrituras, hojasFaltantes, textoCuadricula } from "./xlsx";

const HOJA = `<worksheet><sheetData><row r="2" spans="1:3"><c r="A2" s="4" t="s"><v>0</v></c><c r="C2" s="7"/></row><row r="5"/></sheetData></worksheet>`;

/** Un libro pequeño con rótulos, una celda vacía, una fórmula, una combinada, un marcador y un dato de ejemplo. */
function libro() {
  const hoja = XLSX.utils.aoa_to_sheet([
    ["Problema central", ""],
    ["", ""],
    ["Total", null],
    ["<Indique el tipo de evento>", "Quindío"],
  ]);
  hoja.B3 = { t: "n", v: 0, f: "SUM(B1:B2)" };
  hoja["!merges"] = [XLSX.utils.decode_range("A2:B2")];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja, "Problemática");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

const HOJAS = [{ nombre: "Problemática" }];

describe("escribirCeldaXml", () => {
  it("reemplaza una celda que existe y conserva su estilo", () => {
    const xml = escribirCeldaXml(HOJA, "C2", "Deserción escolar");
    expect(xml).toContain('<c r="C2" s="7" t="inlineStr"><is><t xml:space="preserve">Deserción escolar</t></is></c>');
  });

  it("crea la celda en orden de columna dentro de su fila", () => {
    const xml = escribirCeldaXml(HOJA, "B2", "x");
    expect(xml.indexOf('r="A2"')).toBeLessThan(xml.indexOf('r="B2"'));
    expect(xml.indexOf('r="B2"')).toBeLessThan(xml.indexOf('r="C2"'));
  });

  it("crea la fila en orden si no existe y abre una fila autocerrada", () => {
    const conFila = escribirCeldaXml(HOJA, "B3", "y");
    expect(conFila.indexOf('<row r="3">')).toBeGreaterThan(conFila.indexOf('<row r="2"'));
    expect(conFila.indexOf('<row r="3">')).toBeLessThan(conFila.indexOf('<row r="5"'));
    expect(escribirCeldaXml(HOJA, "A5", "z")).toContain('<row r="5"><c r="A5" t="inlineStr">');
  });

  it("escribe números como números, escapa el texto y vacía con cadena vacía", () => {
    expect(escribirCeldaXml(HOJA, "C2", "1250")).toContain('<c r="C2" s="7"><v>1250</v></c>');
    expect(escribirCeldaXml(HOJA, "C2", "A & B <x>")).toContain("A &amp; B &lt;x&gt;");
    expect(escribirCeldaXml(HOJA, "C2", "")).toContain('<c r="C2" s="7"/>');
  });
});

describe("filtrarEscrituras", () => {
  it("acepta celdas vacías y marcadores, y rechaza rótulos, fórmulas y hojas ajenas", () => {
    const { aceptadas, rechazadas } = filtrarEscrituras(libro(), HOJAS, [
      { hoja: "Problemática", celda: "B1", valor: "Alta deserción" },
      { hoja: "Problemática", celda: "A4", valor: "Natural" },
      { hoja: "Problemática", celda: "A1", valor: "pisado" },
      { hoja: "Problemática", celda: "B3", valor: "9" },
      { hoja: "Otra", celda: "A1", valor: "x" },
    ]);
    expect(aceptadas.map((a) => a.celda)).toEqual(["B1", "A4"]);
    expect(rechazadas.map((r) => r.motivo)).toEqual(["Es un rótulo de la plantilla", "Tiene una fórmula", "La hoja no es del formato"]);
  });

  it("lleva una celda combinada a la primera y deja sobrescribir los datos de ejemplo declarados", () => {
    const { aceptadas } = filtrarEscrituras(
      libro(),
      HOJAS,
      [
        { hoja: "Problemática", celda: "B2", valor: "Causa" },
        { hoja: "Problemática", celda: "B4", valor: "Risaralda" },
      ],
      { Problemática: ["B4:B4"] },
    );
    expect(aceptadas.map((a) => a.celda)).toEqual(["A2", "B4"]);
  });

  it("rechaza filas fuera del rango de la hoja", () => {
    const { rechazadas } = filtrarEscrituras(libro(), [{ nombre: "Problemática", hastaFila: 2 }], [
      { hoja: "Problemática", celda: "B3", valor: "x" },
    ]);
    expect(rechazadas[0].motivo).toBe("Fuera de las filas del formato");
  });
});

describe("escribirXlsx", () => {
  it("escribe sobre el original y pide recalcular al abrir", async () => {
    const original = libro();
    const { aceptadas } = filtrarEscrituras(original, HOJAS, [{ hoja: "Problemática", celda: "B1", valor: "Alta deserción" }]);
    const nuevo = await escribirXlsx(original, aceptadas);

    expect(XLSX.read(nuevo).Sheets["Problemática"].B1.v).toBe("Alta deserción");
    const workbook = await (await JSZip.loadAsync(nuevo)).file("xl/workbook.xml")!.async("string");
    expect(workbook).toContain('fullCalcOnLoad="1"');
    expect(textoCuadricula(nuevo, HOJAS)).toContain('B1="Alta deserción"');
  });
});

describe("hojasFaltantes", () => {
  it("avisa las hojas que la ART quitó o renombró en el original", () => {
    expect(hojasFaltantes(libro(), HOJAS)).toEqual([]);
    expect(hojasFaltantes(libro(), [...HOJAS, { nombre: "Cronograma " }])).toEqual(["Cronograma"]);
  });
});
