import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
vi.mock("@/env", () => ({ env: {} }));

import { fuenteDetalle, libroDetalle, type DatosDetalle } from "./exportar-detalle";

const resultados: DatosDetalle["resultados"] = [
  {
    codigo: "OXIR-01",
    nombre: "Carta de presentación",
    obligatorio: true,
    veredicto: "no_cumple",
    veredictoEvaluador: "no_cumple",
    requisito: { exigibleDesde: "radicacion" },
    justificacion: "No se aporta la **carta**. Costo 100% & #1_x",
    documentosSoporte: ["Doc_tecnico & anexos.pdf"],
    accionRequerida: "Elaborar y firmar la carta.",
    votos: { cumple: 0, parcial: 1, no_cumple: 2, no_aplica: 0 },
    discrepancias: [{ veredicto: "parcial", corridas: 1, justificacion: "Hay un borrador." }],
    comprobaciones: [
      { id: "a", pregunta: "¿Está firmada?", fuente: "Manual OXI-R", condicion: null, respuesta: "no", evidencia: "No hay carta.", votos: null },
    ],
  },
  {
    codigo: "OXIR-02",
    nombre: "Certificado",
    obligatorio: false,
    veredicto: "cumple",
    veredictoEvaluador: "cumple",
    requisito: { exigibleDesde: "estructuracion" },
    justificacion: "Todo bien.",
    documentosSoporte: [],
    accionRequerida: null,
    votos: { cumple: 1, parcial: 0, no_cumple: 0, no_aplica: 0 },
    discrepancias: [],
    comprobaciones: [],
  },
];

const datos: DatosDetalle = { proyecto: "Vías & puentes", fecha: new Date("2026-12-16T15:00:00Z"), filtro: "todos", resultados };

describe("libroDetalle", () => {
  it("escribe una fila por requisito con el texto sin Markdown", async () => {
    const bytes = await libroDetalle(datos);
    const hoja = XLSX.read(bytes).Sheets["Detalle por requisito"];
    const filas = XLSX.utils.sheet_to_json<string[]>(hoja, { header: 1, blankrows: false });
    expect(filas[0]).toEqual(["Detalle por requisito"]);
    expect(filas[3].slice(0, 4)).toEqual(["Código", "Requisito", "Tipo", "Veredicto"]);
    expect(filas[4].slice(0, 6)).toEqual(["OXIR-01", "Carta de presentación", "Obligatorio", "No cumple", "2 de 3 corridas", "No se aporta la carta. Costo 100% & #1_x"]);
    expect(filas[4][7]).toBe("Una corrida dijo parcial. Hay un borrador.");
    expect(filas[5].slice(0, 5)).toEqual(["OXIR-02", "Certificado", "Opcional", "Cumple", "1 de 1 corrida"]);
    expect(filas[5][9]).toBe("Ninguna");
  });

  it("ajusta el texto de las celdas y fija el encabezado", async () => {
    const zip = await JSZip.loadAsync(await libroDetalle(datos));
    const estilos = await zip.file("xl/styles.xml")!.async("string");
    const hoja = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(estilos).toContain('wrapText="1"');
    expect(hoja).toContain('<c r="A5" s="1"');
    expect(hoja).toContain('<c r="F6" s="2"');
    expect(hoja).toContain('state="frozen"');
  });
});

describe("fuenteDetalle", () => {
  it("escapa el texto y marca el filtro activo", () => {
    const fuente = fuenteDetalle({ ...datos, filtro: "no_cumple", resultados: [resultados[0]] });
    expect(fuente).toContain("Vías \\& puentes");
    expect(fuente).toContain("Costo 100\\% \\& \\#1\\_x");
    expect(fuente).toContain("\\textbf{Filtro:} Faltan");
    expect(fuente).not.toContain("**");
    expect(fuente).not.toContain("\\arraybackslash");
  });
});
