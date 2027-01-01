import { describe, expect, it } from "vitest";
import { problemasExternoLibro, type HojaTexto } from "./uso-externo-libro";

const hoja = (nombre: string, filas: string[][]): HojaTexto => ({
  nombre,
  filas: filas.map((f) => f.map((texto) => ({ texto }))),
});

describe("problemasExternoLibro", () => {
  it("detecta hoja Fuentes, nombres de archivos y notas internas con hoja y celda (caso estudio-mercado-cafe)", () => {
    const generado: HojaTexto[] = [
      hoja("Precios por ítem", [
        ["ESTUDIO DE MERCADO"],
        ["Valores unitarios en pesos. Estudio de mercado interno. 1 de enero de 2027."],
        ["Código", "Descripción", "Total"],
      ]),
      hoja("Fuentes", [
        ["DOCUMENTOS USADOS"],
        ["Cotizacion_AgroMaq_2026.xlsx, hoja Cotización", "AGROMAQ"],
        ["Oferta_Tecnica_Andina.xlsx, hoja Items", "ANDINA"],
      ]),
    ];
    const problemas = problemasExternoLibro(generado, [], ["Cotizacion_AgroMaq_2026.xlsx", "Oferta_Tecnica_Andina.xlsx"]);
    expect(problemas).toEqual(expect.arrayContaining([
      expect.stringContaining('Hoja "Precios por ítem", celda A2'),
      expect.stringContaining('Hoja "Fuentes": un Excel externo no lleva hoja de fuentes'),
      expect.stringContaining('Hoja "Fuentes", celda A2'),
      expect.stringContaining("Cotizacion_AgroMaq_2026.xlsx"),
      expect.stringContaining('Hoja "Fuentes", celda A3'),
    ]));
  });

  it("no devuelve lo que ya traía un libro del expediente que se está editando", () => {
    const original = [
      hoja("Presupuesto", [
        ["Fuente: Cotizacion_AgroMaq_2026.xlsx"],
        ["Nota interna de gerencia para control"],
        ["Total", "100"],
      ]),
    ];
    const editado = [
      hoja("Presupuesto", [
        ["Fuente: Cotizacion_AgroMaq_2026.xlsx"],
        ["Nota interna de gerencia para control"],
        ["Total", "120"],
      ]),
    ];
    expect(problemasExternoLibro(editado, [original], ["Cotizacion_AgroMaq_2026.xlsx"])).toEqual([]);
    // Pero si Hugo agrega una celda nueva con texto interno, esa sí se devuelve.
    const conNuevo = [hoja("Presupuesto", [...editado[0].filas.map((f) => f.map((c) => c.texto)), ["Preparado por Hugo"]])];
    expect(problemasExternoLibro(conNuevo, [original], ["Cotizacion_AgroMaq_2026.xlsx"])).toEqual([
      expect.stringContaining('Hoja "Presupuesto", celda A4'),
    ]);
  });

  it("deja pasar un Excel externo limpio para una alcaldía y solo señala archivos que están en el expediente", () => {
    const limpio = [
      hoja("Estudio de mercado", [
        ["Estudio de mercado, planta de beneficio de café"],
        ["Valores unitarios en pesos colombianos antes de IVA, según tres cotizaciones de diciembre de 2026."],
        ["Anexos", "Adjuntar propuesta en formato.pdf y ficha técnica."],
        ["Alcance", "Incluye revisión del documento interno de calidad del proveedor."],
        ["EQ-01", "Despulpadora ecológica", "18500000"],
      ]),
    ];
    expect(problemasExternoLibro(limpio, [], ["Cotizacion_AgroMaq_2026.xlsx"])).toEqual([]);

    const conEspacios = [hoja("Oferta", [["Fuente: Matriz sedes Boyacá nov 2026.xlsx"]])];
    expect(problemasExternoLibro(conEspacios, [], ["Matriz sedes Boyacá nov 2026.xlsx"])).toEqual([
      expect.stringContaining("Matriz sedes Boyacá nov 2026.xlsx"),
    ]);
  });
});
