import { describe, expect, it } from "vitest";
import { calcularHoja, FormulaInvalidaError, letraColumna, numeroDe } from "./hoja-calculo";

describe("numeroDe", () => {
  it("lee pesos, miles, decimales y porcentajes como se escriben en Colombia", () => {
    expect(numeroDe("$1.467.000", "pesos")).toBe(1467000);
    expect(numeroDe("2.948", "numero")).toBe(2948);
    expect(numeroDe("10.436.639.169,28", "pesos")).toBe(10436639169.28);
    expect(numeroDe("1467000.5", "pesos")).toBe(1467000.5);
    expect(numeroDe("0.125", "numero")).toBe(0.125);
    expect(numeroDe("19%", "porcentaje")).toBe(0.19);
    expect(numeroDe("19", "porcentaje")).toBe(0.19);
    expect(numeroDe("[pendiente]", "pesos")).toBeNull();
    expect(numeroDe("", "pesos")).toBeNull();
  });
});

describe("calcularHoja", () => {
  const columnas = [
    { titulo: "Ítem", tipo: "texto" as const },
    { titulo: "Cantidad", tipo: "numero" as const },
    { titulo: "Valor unitario", tipo: "pesos" as const },
    { titulo: "Subtotal", tipo: "pesos" as const, formula: "{cantidad} * {Valor Unitario}" },
    { titulo: "Total con IVA", tipo: "pesos" as const, formula: "{Subtotal} + {Subtotal} * 19%", sumar: true },
  ];

  it("convierte la fórmula en la de cada fila, con su valor, y suma el total", () => {
    const { celdas, total } = calcularHoja(columnas, [["Portátil", "10", "1000", "", ""], ["Tableta", "2", "500", "", ""]], 5);
    expect(celdas[0][3]).toEqual({ formula: 'IF(AND(COUNT(B5)=1,COUNT(C5)=1),IFERROR((B5*C5),""),"")', valor: 10000 });
    expect(celdas[1][4]).toMatchObject({ valor: 1190 });
    expect(total?.[4]).toEqual({ formula: 'IF(COUNT(E5:E6)=0,"",SUM(E5:E6))', valor: 13090 });
  });

  it("deja en blanco, y no en cero, lo que falta por llenar", () => {
    const { celdas, total } = calcularHoja(columnas, [["Portátil", "10", "", "", ""]], 5);
    expect(celdas[0][4]).toMatchObject({ valor: null });
    expect(total?.[4]).toMatchObject({ valor: null });
  });

  it("promedia solo las cotizaciones que hay", () => {
    const tres = ["A", "B", "C"].map((titulo) => ({ titulo, tipo: "pesos" as const }));
    const { celdas } = calcularHoja([...tres, { titulo: "Promedio", tipo: "pesos", formula: "PROMEDIO({A}, {B}, {C})" }], [["3000000", "3200000", "", ""]], 2);
    expect(celdas[0][3]).toMatchObject({ formula: expect.stringContaining("AVERAGE(A2,B2,C2)"), valor: 3100000 });
  });

  it("explica una fórmula que no sirve", () => {
    const con = (formula: string) => () => calcularHoja([columnas[1], { titulo: "X", tipo: "numero", formula }], [["1", ""]], 2);
    expect(con("{Cantida} * 2")).toThrow(/Las columnas son: Cantidad, X/);
    expect(con("{X} + 1")).toThrow(/depende de sí misma/);
    expect(con("HOY()")).toThrow(FormulaInvalidaError);
    expect(con("{Cantidad} *")).toThrow(/incompleta/);
  });

  it("nombra las columnas después de la Z", () => {
    expect([0, 25, 26, 701, 702].map(letraColumna)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});
