import { describe, expect, it } from "vitest";
import { calcularHoja, FormulaInvalidaError, letraColumna, numeroDe, soloDanElIva, type ColumnaCalculo } from "./hoja-calculo";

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
    const { celdas, total } = calcularHoja(columnas, [[{ texto: "Portátil" }, { numero: 10 }, { numero: 1000 }, null, null], [{ texto: "Tableta" }, { numero: 2 }, { numero: 500 }, null, null]], 5);
    expect(celdas[0][3]).toEqual({ formula: 'IF(COUNT(B5,C5)=2,IFERROR(B5*C5,""),"")', valor: 10000 });
    expect(celdas[1][4]).toMatchObject({ valor: 1190 });
    expect(total?.[4]).toEqual({ formula: 'IF(COUNT(E5:E6)=0,"",SUM(E5:E6))', valor: 13090 });
  });

  it("deja en blanco, y no en cero, lo que falta por llenar", () => {
    const { celdas, total } = calcularHoja(columnas, [[{ texto: "Portátil" }, { numero: 10 }, null, null, null]], 5);
    expect(celdas[0][4]).toMatchObject({ valor: null });
    expect(total?.[4]).toMatchObject({ valor: null });
  });

  it("promedia solo las cotizaciones que hay", () => {
    const tres = ["A", "B", "C"].map((titulo) => ({ titulo, tipo: "pesos" as const }));
    const { celdas } = calcularHoja([...tres, { titulo: "Promedio", tipo: "pesos", formula: "PROMEDIO({A}, {B}, {C})" }], [[{ numero: 3000000 }, { numero: 3200000 }, null, null]], 2);
    expect(celdas[0][3]).toMatchObject({ formula: expect.stringContaining("AVERAGE(A2,B2,C2)"), valor: 3100000 });
  });

  it("explica una fórmula que no sirve", () => {
    const con = (formula: string) => () => calcularHoja([columnas[1], { titulo: "X", tipo: "numero", formula }], [[{ numero: 1 }, null]], 2);
    expect(con("{Cantida} * 2")).toThrow(/Las columnas son: Cantidad, X/);
    expect(con("{X} + 1")).toThrow(/depende de sí misma/);
    expect(con("HOY()")).toThrow(FormulaInvalidaError);
    expect(con("{Cantidad} *")).toThrow(/incompleta/);
  });

  it("nombra las columnas después de la Z", () => {
    expect([0, 25, 26, 701, 702].map(letraColumna)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});

describe("soloDanElIva", () => {
  const hoja = (titulo: string, formula: string, otras: ColumnaCalculo[] = []): ColumnaCalculo[] => [
    { titulo: "Cantidad", tipo: "numero" },
    { titulo: "Tarifa IVA", tipo: "porcentaje" },
    { titulo: "Precio", tipo: "pesos", llenar: true },
    { titulo: "Transporte", tipo: "pesos", llenar: true },
    ...otras,
    { titulo, tipo: "pesos", formula },
  ];

  it.each([
    ["Precio con IVA", "{Precio} * 19%"],
    ["Precio con IVA", "{Precio} * 0.05"],
    ["Precio con IVA", "{Precio} * {Tarifa IVA}"],
    ["Valor total con el IVA", "{Cantidad} * ({Precio} + {Transporte}) * 19%"],
    ["Total (IVA incluido)", "({Precio} + {Transporte}) * {Tarifa IVA}"],
  ])("señala %s = %s", (titulo, formula) => expect(soloDanElIva(hoja(titulo, formula))).toEqual([titulo]));

  it.each([
    ["Precio con IVA", "{Precio} * 1.19"],
    ["Precio con IVA", "{Precio} * (1 + {Tarifa IVA})"],
    ["Precio con IVA", "{Precio} + {Precio} * 19%"],
    ["IVA 19 %", "{Precio} * 19%"],
    ["Anticipo con IVA", "{Precio} * 1.19 * 30%"],
    ["Diferencia con IVA", "({Precio} - {Transporte}) * 1.19"],
  ])("deja pasar %s = %s", (titulo, formula) => expect(soloDanElIva(hoja(titulo, formula))).toEqual([]));

  it("sigue las columnas de por medio y no mira un porcentaje que parte de otra ya con IVA", () => {
    const iva: ColumnaCalculo = { titulo: "Impuesto", tipo: "pesos", formula: "{Precio} * 19%" };
    expect(soloDanElIva(hoja("Precio con IVA", "{Impuesto}", [iva]))).toEqual(["Precio con IVA"]);
    expect(soloDanElIva(hoja("Precio con IVA", "{Precio} + {Impuesto}", [iva]))).toEqual([]);
    const conIva: ColumnaCalculo = { titulo: "Total con IVA", tipo: "pesos", formula: "{Precio} * 1.19" };
    expect(soloDanElIva(hoja("Retención con IVA", "{Total con IVA} * 5%", [conIva]))).toEqual([]);
  });
});

describe("casillas para llenar", () => {
  const columnas = [
    { titulo: "Días", tipo: "numero" },
    { titulo: "Tarifa", tipo: "pesos", llenar: true },
    { titulo: "Viaje", tipo: "pesos", llenar: true },
    { titulo: "Costo", tipo: "pesos", formula: "({Tarifa}+{Viaje})*{Días}", sumar: true },
  ] as const;

  it("en + exige el primer término que sea columna y omite el opcional vacío", () => {
    const { celdas, total } = calcularHoja(columnas, [
      [{ numero: 3 }, { numero: 500 }, null], [{ numero: 5 }, null, null], [null, { numero: 20 }, { numero: 2 }], [{ numero: 2 }, { numero: 0 }, null], [{ numero: 1 }, { texto: "N/A" }, { numero: 30 }],
    ], 6);
    expect(celdas.map((f) => f[3])).toMatchObject([1500, null, null, 0, null].map((valor) => ({ valor })));
    expect(total?.[3]).toMatchObject({ valor: 1500 });
  });

  it("en SUMA, PROMEDIO, MIN y MAX pasa por alto los textos como Excel", () => {
    const estudio = [
      ...["Prov 1", "Prov 2", "Prov 3"].map((titulo) => ({ titulo, tipo: "pesos" as const })),
      { titulo: "Promedio", tipo: "pesos" as const, formula: "PROMEDIO({Prov 1},{Prov 2},{Prov 3})", sumar: true },
      { titulo: "Mínimo", tipo: "pesos" as const, formula: "MIN({Prov 1},{Prov 2},{Prov 3})" },
      { titulo: "Máximo", tipo: "pesos" as const, formula: "MAX({Prov 1},{Prov 2},{Prov 3})" },
      { titulo: "Suma", tipo: "pesos" as const, formula: "SUMA({Prov 1},{Prov 2},{Prov 3})" },
    ];
    const { celdas } = calcularHoja(estudio, [
      [{ numero: 4320000 }, { numero: 4500000 }, { texto: "NO COTIZADO" }, null, null, null, null],
      [{ texto: "NO COTIZADO" }, { texto: "N/A" }, null, null, null, null, null],
    ], 4);
    expect(celdas[0].slice(3)).toMatchObject([{ valor: 4410000 }, { valor: 4320000 }, { valor: 4500000 }, { valor: 8820000 }]);
    expect(celdas[0][3]).toMatchObject({ formula: 'IF(COUNT(A4,B4,C4)>0,IFERROR(AVERAGE(A4,B4,C4),""),"")' });
    expect(celdas[1].slice(3)).toMatchObject([{ valor: null }, { valor: null }, { valor: null }, { valor: null }]);
  });

  it("exige los factores y los datos fijos aunque haya otro sumando", () => {
    for (const formula of ["{Tarifa}*{Días}+{Viaje}", "{Días}+{Tarifa}+{Viaje}"]) {
      const { total } = calcularHoja([...columnas.slice(0, 3), { ...columnas[3], formula }], [[null, null, { numero: 25 }]], 5);
      expect(total?.[3]).toMatchObject({ valor: null });
    }
    expect(calcularHoja([...columnas.slice(0, 3), { ...columnas[3], formula: "{Tarifa}*{Días}+{Viaje}" }], [[{ numero: 3 }, null, { numero: 25 }]], 5).total?.[3]).toMatchObject({ valor: null });
  });
});

it("mantiene los factores obligatorios al sumar un cargo opcional y no redondea los pesos", () => {
  const { celdas, total } = calcularHoja([
    { titulo: "Metros", tipo: "numero" },
    { titulo: "Precio", tipo: "pesos", llenar: true },
    { titulo: "Montaje", tipo: "pesos", llenar: true },
    { titulo: "Importe", tipo: "pesos", formula: "{Metros}*{Precio}+{Montaje}", sumar: true },
  ], [[{ numero: 1.125 }, { numero: 13 }, null], [{ numero: 2 }, null, { numero: 5 }], [{ numero: 0 }, { numero: 1 }, { numero: 7 }]], 8);
  expect(celdas[0][3]).toEqual({ formula: 'IF(AND(OR(ISBLANK(C8),ISNUMBER(C8)),COUNT(A8,B8)=2),IFERROR((A8*B8)+C8,""),"")', valor: 14.625 });
  expect(celdas[1][3]).toMatchObject({ valor: null });
  expect(total?.[3]).toMatchObject({ valor: 21.625 });
});

describe("datos obligatorios y opcionales", () => {
  const entradas = ["Precio", "Cargo"].map((titulo) => ({ titulo, tipo: "pesos" as const, llenar: true }));
  it.each([
    ["{Precio}+{Cargo}", [null, 20, 25, null]],
    ["{Precio}-{Cargo}", [null, 20, 15, null]],
    ["{Precio}+50000", [null, 50020, 50020, null]],
    ["50000+{Precio}", [null, 50020, 50020, null]],
    ["50000+{Precio}+{Cargo}", [null, 50020, 50025, null]],
    ["SUMA({Precio},{Cargo})", [5, 20, 25, null]],
  ] as const)("distingue el primer término que sea columna en %s", (formula, esperado) => {
    const { celdas } = calcularHoja([...entradas, { titulo: "Neto", tipo: "pesos", formula }], [
      [null, { numero: 5 }], [{ numero: 20 }, null], [{ numero: 20 }, { numero: 5 }], [null, null],
    ], 3);
    expect(celdas.map((f) => f[2])).toMatchObject(esperado.map((valor) => ({ valor })));
  });

  it.each(["NO COTIZADO", "$ 1.250.000", " ", "N/A", "Por definir"])("un texto como «%s» invalida + y - pero no SUMA", (texto) => {
    for (const formula of ["{Precio}+{Cargo}", "{Precio}-{Cargo}"]) {
      const { celdas } = calcularHoja([...entradas, { titulo: "Neto", tipo: "pesos", formula }], [
        [{ texto }, { numero: 5 }], [{ numero: 20 }, { texto }],
      ], 3);
      expect(celdas.map((f) => f[2])).toMatchObject([{ valor: null }, { valor: null }]);
    }
    const { celdas } = calcularHoja([...entradas, { titulo: "Neto", tipo: "pesos", formula: "SUMA({Precio},{Cargo})" }], [
      [{ texto }, { numero: 5 }], [{ numero: 20 }, { texto }],
    ], 3);
    expect(celdas.map((f) => f[2])).toMatchObject([{ valor: 5 }, { valor: 20 }]);
  });

  it("marca solo las casillas opcionales para que cualquier texto en ellas se resalte", () => {
    const { soloOpcionales } = calcularHoja([...entradas, { titulo: "Neto", tipo: "pesos", formula: "{Precio}+{Cargo}" }], [[null, null, null]], 3);
    expect([...soloOpcionales]).toEqual([1]);
  });
});

it.each([
  ["REDONDEAR.MAS({Bultos}/{Cupo},0)", 31, "ROUNDUP", 4],
  ["ROUNDUP(-{Bultos}/{Cupo},0)", 31, "ROUNDUP", -4],
  ["REDONDEAR(-{Bultos},2)", 1.005, "ROUND", -1.01],
  ["ROUND({Bultos},-1)", 25, "ROUND", 30],
  ["ROUNDUP({Bultos}+0.2,1)", 0.1, "ROUNDUP", 0.3],
] as const)("calcula y guarda %s", (formula, bultos, nombre, valor) => {
  const { celdas } = calcularHoja([
    { titulo: "Bultos", tipo: "numero" }, { titulo: "Cupo", tipo: "numero" }, { titulo: "Resultado", tipo: "numero", formula },
  ], [[{ numero: bultos }, { numero: 10 }], [null, { numero: 10 }]], 6);
  expect(celdas[0][2]).toMatchObject({ formula: expect.stringContaining(nombre + "("), valor });
  expect(celdas[1][2]).toMatchObject({ valor: null });
});
