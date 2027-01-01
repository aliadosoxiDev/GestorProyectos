import { describe, expect, it } from "vitest";
import { avisosNumerosComoTexto, encabezadosDelLibro, hojasParaPandas, type Hoja } from "./libros";

describe("lo escrito encima de la tabla", () => {
  const tabla: Hoja["filas"] = [["Ítem", "Unidad", "Valor"], ["Cemento", "bulto", 38000]];

  it("sale una vez cada texto, con los números y las fechas que lo acompañan", () => {
    const [h] = encabezadosDelLibro([{ nombre: "Precios", filas: [["ACUEDUCTO  EL CEDRAL", "ACUEDUCTO EL CEDRAL"], [], ["Valores sin IVA", null], ["Versión", 3, new Date("2026-11-20T00:00:00Z")], ...tabla] }]);
    expect(h).toMatchObject({ encimaDeLaTabla: "ACUEDUCTO EL CEDRAL | Valores sin IVA | Versión | 3 | 2026-11-20", filaEncabezado: 5 });
  });

  it("no va si la tabla empieza arriba, y se corta si es muy largo", () => {
    expect(encabezadosDelLibro([{ nombre: "Precios", filas: tabla }])[0]).not.toHaveProperty("encimaDeLaTabla");
    const [larga] = encabezadosDelLibro([{ nombre: "Precios", filas: [["Nota ".repeat(200)], ...tabla] }]);
    expect(larga).toHaveProperty("encimaDeLaTabla.length", 401);
  });
});

describe("detección de números escritos como texto", () => {
  it("avisa sin duda en matrícula mezclada con enteros y miles en texto, sin inventar totales", () => {
    const hoja: Hoja = {
      nombre: "SEDES",
      filas: [
        ["GOBERNACIÓN DE BOYACÁ"],
        ["No.", "MUNICIPIO", "CÓDIGO DANE SEDE", "MATRÍCULA"],
        [1, "Chiquinquirá", 215000162389, 131],
        [2, "Chiquinquirá", 215000119438, "1.187"],
        [3, "Chiquinquirá", 215000290935, "14"],
        [null, "Subtotal Chiquinquirá", null, 131],
        [4, "Ramiriquí", 215000654658, 924],
        [5, "Ramiriquí", 215000927247, "1.027"],
        [null, "Subtotal Ramiriquí", null, 924],
      ],
      formulas: [{ celda: "D6", formula: "SUM(D3:D5)" }, { celda: "D9", formula: "SUM(D7:D8)" }],
    };
    const [enc] = encabezadosDelLibro([hoja]);
    expect(enc.numerosComoTexto).toHaveLength(2);
    expect(enc.numerosComoTexto![0]).toContain("MATRÍCULA (D): 3 de 5 números están como texto");
    expect(enc.numerosComoTexto![0]).toContain("punto es separador de miles (equivale a 1187)");
    expect(enc.numerosComoTexto![0]).toContain("D6, D9 usan esta columna y no toman esos textos");
    expect(enc.numerosComoTexto![0]).not.toMatch(/dan \d|son \d/);
    expect(enc.numerosComoTexto![1]).toContain("isinstance(v, str)");
    expect(enc.numerosComoTexto![1]).toContain("No uses pd.to_numeric");
    expect(hojasParaPandas([hoja])[0].numerosComoTexto).toEqual(enc.numerosComoTexto);
  });

  it("dice las dos lecturas cuando hay duda por decimales, unidad de medida o coma, y no duda si los números son enteros", () => {
    const hojas: Hoja[] = [
      { nombre: "Area", filas: [["S", "Área m² (punto decimal)"], ["N", "1.125"], ["S", 1.25]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "US", filas: [["S", "Units (US)"], ["N", "1,187"], ["S", 1200]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Avance", filas: [["S", "Avance (%)"], ["N", "12,5"], ["S", 0.1]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Pct", filas: [["S", "Avance"], ["N", "12,5%"], ["S", 0.1]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Menores", filas: [["S", "Costo"], ["N", "1.300"], ["S", 200]], formulas: [{ celda: "B4", formula: "SUBTOTAL(109,B2:B3)" }] },
      { nombre: "Horas", filas: [["S", "Horas"], ["N", "1.500"], ["S", 3]], formulas: [{ celda: "B4", formula: "AVERAGE(B2:B3)" }] },
    ];
    const avisos = avisosNumerosComoTexto(hojas).filter((a) => !a.includes("Para convertir en pandas"));
    expect(avisos).toHaveLength(6);
    expect(avisos[0]).toContain("comprueba si el punto es de miles (1125) o decimal (1.125)");
    expect(avisos[1]).toContain("comprueba si la coma es de miles (1187) o decimal (1.187)");
    expect(avisos[2]).toContain("comprueba la escala (12.5 o 0.125)");
    expect(avisos[3]).toContain("porcentaje escrito como texto");
    expect(avisos[4]).toContain("punto es separador de miles (equivale a 1300)");
    expect(avisos[5]).toContain("La fórmula B4 usa esta columna y no toma ese texto");
  });

  it("avisa cuando toda la columna es texto, en SUM(B:B), en DANE mezclado, y agrupa hojas anchas", () => {
    const hojas: Hoja[] = [
      { nombre: "TodoMiles", filas: [["Sede", "Matrícula"], ["a", "1.204"], ["b", "2.310"], ["c", "3.118"]] },
      { nombre: "TodoLlano", filas: [["Código", "Pedidos"], ["T07", "21"], ["T12", "37"], ["T14", "15"]] },
      { nombre: "ColEntera", filas: [["Sede", "Matrícula"], ["a", "12"], ["b", "30"]], formulas: [{ celda: "E1", formula: "SUM(B:B)" }] },
      { nombre: "Apostrofo", filas: [["Ítem", "Valor"], ["a", "1'200.000"], ["b", 350000]] },
      { nombre: "DaneMezcla", filas: [["Código DANE", "Sede"], ["063001000101", "a"], [163001000102, "b"]] },
    ];
    const avisos = avisosNumerosComoTexto(hojas).filter((a) => !a.includes("Para convertir en pandas"));
    expect(avisos).toHaveLength(5);
    expect(avisos[0]).toContain("3 de 3 números están como texto");
    expect(avisos[0]).toContain("equivale a 1204");
    expect(avisos[1]).toContain("3 de 3 números están como texto");
    expect(avisos[2]).toContain("La fórmula E1 usa esta columna");
    expect(avisos[3]).toContain("equivale a 1200000");
    expect(avisos[4]).toContain("mezcla 1 códigos como texto y 1 como número");

    const ancha: Hoja = {
      nombre: "Ancha",
      filas: [
        ["Sede", ...Array.from({ length: 60 }, (_, i) => `Indicador ${i}`)],
        ...Array.from({ length: 6 }, (_, r) => [`S${r}`, ...Array.from({ length: 60 }, (_, i) => (r % 2 === 0 ? `1.2${String(i).padStart(2, "0")}` : 40 + i))]),
      ],
    };
    const avAncha = avisosNumerosComoTexto([ancha]);
    expect(avAncha).toHaveLength(2);
    expect(avAncha[0]).toContain("60 columnas");
    expect(avAncha.join("\n").length).toBeLessThan(800);
  });

  it("no descarta columnas sumadas por su encabezado, avisa texto como 40 rollos y conserva tildes en nombres de hoja", () => {
    const hojas: Hoja[] = [
      { nombre: "Rollos", filas: [["S", "Cantidad"], ["N", "40 rollos"], ["S", 10]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Mes", filas: [["S", "Costo por mes"], ["N", "1.500"], ["S", 2000]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Ref", filas: [["S", "Precio de referencia"], ["N", "2.000"], ["S", 3000]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Long", filas: [["S", "Longitud en m"], ["N", "3,5"], ["S", 4]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Area2", filas: [["S", "Área m2"], ["N", "1.5"], ["S", 2]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "TotalSt", filas: [["S", "Precio"], ["Total Station", "150"], ["S", 200]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Bogotá", filas: [["R", "Importe"], ["a", 200], ["b", 300]], formulas: [{ celda: "B4", formula: "SUM(B2:B3)" }] },
      { nombre: "Bogota", filas: [["R", "Importe"], ["a", "1.500"], ["b", 300]] },
    ];
    const avisos = avisosNumerosComoTexto(hojas).filter((a) => !a.includes("Para convertir en pandas"));
    expect(avisos).toHaveLength(7);
    expect(avisos[0]).toContain('texto que no es número (ejemplo "40 rollos")');
    expect(avisos[1]).toContain("punto es separador de miles (equivale a 1500)");
    expect(avisos[2]).toContain("punto es separador de miles (equivale a 2000)");
    expect(avisos[6]).toContain("Hoja Bogota");
    expect(avisos[6]).not.toContain("Bogotá!B4");
  });

  it("avisa si supera el límite de celdas y no da falsas alarmas en códigos, órdenes, nombres, No cotizado ni texto libre", () => {
    const limpias: Hoja[] = [
      { nombre: "Codigos", filas: [["Ítem", "Versión", "Piso", "Artículo de ley", "Latitud", "X (grados)", "Teléfono", "Hora", "Fecha", "Código DANE", "Obs"], [1, "1.001", "2", "1.125", "4.712", "-74.125", "3011234567", "12:30", "15/02/2026", "115000980067", "Sin novedad"], ["1.1", "2.005", 3, "1.126", "4.735", "-74.135", "3011234568", "13:45", "16/02/2026", "215000162389", "100"], ["2.10", "2.006", 4, "1.127", "4.740", "-74.140", "3011234569", "14:00", "17/02/2026", "05001", "Pendiente"]] },
      { nombre: "Ordenes", filas: [["Estrato", "Aula", "Acta", "Semana", "Contrato", "Póliza", "Documento", "Cuándo"], ["1", "101", "1", "1", "123", "1.234.567", "25.041.338", "2026"], [2, 202, 2, 2, 456, 456789, 1088245331, 2027]] },
      { nombre: "NoCot", filas: [["Ítem", "P1", "P2"], ["a", 100, "No cotizado"], ["b", "N/A", 90]], formulas: [{ celda: "D2", formula: "AVERAGE(B2:C2)" }, { celda: "D3", formula: "AVERAGE(B3:C3)" }] },
      { nombre: "ItemsSinTitulo", filas: [[1, "Obra"], ["1.1", "Base"], ["2.10", "Cierre"]] },
      { nombre: "EDT", filas: [["Nivel", "Actividad"], ["1.1.1", "A"], ["1.1.2", "B"]] },
    ];
    expect(avisosNumerosComoTexto(limpias)).toEqual([]);

    const grande: Hoja = { nombre: "Grande", filas: [["A", "B"], ...Array.from({ length: 20 }, (_, i) => [i, i])] };
    expect(avisosNumerosComoTexto([grande], 10)[0]).toContain("supera el límite de 10 celdas");
  });

  it("nombra cada columna en la receta de pandas según su formato y no da receta si hay duda", () => {
    const mixta: Hoja = {
      nombre: "Sedes",
      filas: [
        ["Sede", "Bultos", "Toneladas (t)", "Tasa", "Peso (kg)", "Mixto"],
        ["La Mesa", "1.200", "0.500", "12,5", "1.250", "1.200"],
        ["El Roble", 800, 1.25, 10, 2.5, "0.500"],
      ],
    };
    const avisos = avisosNumerosComoTexto([mixta]);
    const recetas = avisos.filter((a) => a.includes("Para convertir en pandas"));
    expect(recetas).toHaveLength(3);
    expect(recetas.find((r) => r.includes('d["Bultos"]'))).toContain("v.replace('.','').replace(',','.')");
    expect(recetas.find((r) => r.includes('d["Toneladas (t)"]'))).toContain("float(v.strip())");
    expect(recetas.find((r) => r.includes('d["Toneladas (t)"]'))).not.toContain("replace('.','')");
    expect(recetas.find((r) => r.includes('d["Tasa"]'))).toContain("v.replace(',','.')");
    expect(recetas.find((r) => r.includes('d["Tasa"]'))).not.toContain("replace('.','')");
    // Columnas dudosas o con formatos incompatibles: avisa sin dar receta automática.
    expect(recetas.some((r) => r.includes("Peso (kg)") || r.includes("Mixto"))).toBe(false);
    expect(avisos.find((a) => a.includes("Peso (kg)"))).toContain("sin receta automática");
    expect(avisos.find((a) => a.includes("Mixto"))).toContain("mezcla formatos");
  });
});
