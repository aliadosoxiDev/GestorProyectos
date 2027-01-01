import { describe, expect, it } from "vitest";
import { calcularTabla, columnaDe, numero } from "./calculo-tablas";
import { tablasEnCeldas } from "./tablas";

const MATRIZ = [
  "## Hoja: Sheet1",
  "MUNICIPIO | SEDE | MATRICULA | Equipos asignados | VEL_4P | TEC_4P",
  "SANTA ROSA DE CABAL | SE LA HERMOSA | 612 |  | 250 | Fibra Óptica",
  "SANTA ROSA DE CABAL | SE FRANCISCO JOSE DE CALDAS | 883 | 96 | 250 | Fibra Óptica",
  "SANTA ROSA DE CABAL | SE EL LEMBO | 20 | 6 | 20 | Radio",
  "PUEBLO RICO | SE SAN PABLO | 374 | 44 | 250 | Fibra Óptica",
  "PUEBLO RICO | SE PIO XII | 1.313 | 37 | 200 | Radio",
].join("\n");

const [matriz] = tablasEnCeldas(MATRIZ, "VEL_4P");

describe("numero", () => {
  it("lee miles y decimales con punto o coma", () => {
    expect(numero("3.255")).toBe(3255);
    expect(numero("3,255")).toBe(3255);
    expect(numero("267.3")).toBe(267.3);
    expect(numero("267,3")).toBe(267.3);
    expect(numero("1.234.567,5")).toBe(1234567.5);
    expect(numero("$ 1.500")).toBe(1500);
    expect(numero("")).toBeNull();
    expect(numero("N/A")).toBeNaN();
    expect(numero("0.500")).toBe(0.5);
    expect(numero("0,25")).toBe(0.25);
  });
});

describe("columnaDe", () => {
  it("busca sin tildes ni mayúsculas y pide el nombre completo si hay varias", () => {
    expect(columnaDe(["MUNICIPIO", "MATRICULA"], "matrícula")).toBe(1);
    expect(columnaDe(["VEL_4P", "TEC_4P"], "4p")).toEqual({ error: expect.stringContaining("varias") });
    expect(columnaDe(["VEL_4P"], "perfil")).toEqual({ error: expect.stringContaining("no tiene") });
  });
});

describe("calcularTabla", () => {
  it("suma una columna con las celdas vacías como 0", () => {
    expect(calcularTabla(matriz, { filas: "santa rosa", sumar: ["Equipos asignados"], listar: "SEDE" })).toEqual({
      filas: 3,
      valores: ["SE LA HERMOSA", "SE FRANCISCO JOSE DE CALDAS", "SE EL LEMBO"],
      sumas: { "Equipos asignados": { total: 102, vacias: 1, noNumericas: [] } },
    });
  });

  it("agrupa y filtra por una columna con palabras completas", () => {
    expect(calcularTabla(matriz, { donde: [{ columna: "VEL_4P", contiene: "20" }] })).toMatchObject({ filas: 1, valores: ["SANTA ROSA DE CABAL"] });
    expect(calcularTabla(matriz, { agruparPor: "MUNICIPIO", sumar: ["MATRICULA"] })).toMatchObject({
      grupos: [
        { valor: "SANTA ROSA DE CABAL", filas: 3, sumas: { MATRICULA: 1515 } },
        { valor: "PUEBLO RICO", filas: 2, sumas: { MATRICULA: 1687 } },
      ],
    });
  });

  it("cuenta las marcas de un formulario", () => {
    const [tabla] = tablasEnCeldas(
      "Indicar por sede el nivel de velocidad\n| Sede | Alta | Media | Baja | Nula |\n| Opirama | | | | X |\n| Matecaña | | X | | |\n| Sausagua | | | | X (3) |",
      "nivel de velocidad",
    );
    expect(calcularTabla(tabla, { donde: [{ columna: "Nula", contiene: "x" }] })).toEqual({ filas: 2, valores: ["Opirama", "Sausagua"] });
  });

  it("no cuenta ni suma las filas de total o subtotal", () => {
    const [tabla] = tablasEnCeldas(
      ["MUNICIPIO | SEDE | EQUIPOS", "SANTA ROSA | SE EL LEMBO | 6", "SANTA ROSA | SE LA HERMOSA | 4", "Subtotal Santa Rosa |  | 10", "TOTAL |  | 10"].join("\n"),
      "equipos",
    );
    expect(calcularTabla(tabla, { filas: "santa rosa", sumar: ["EQUIPOS"] })).toMatchObject({
      filas: 2,
      sumas: { EQUIPOS: { total: 10 } },
      filasDeTotal: ["Subtotal Santa Rosa"],
    });
  });

  it("marca como parcial el cálculo sobre una hoja recortada", () => {
    expect(calcularTabla({ ...matriz, recortada: true }, {})).toMatchObject({ parcial: true });
  });

  it("nombra las columnas cuando una no existe", () => {
    expect(calcularTabla(matriz, { sumar: ["perfiles"] })).toEqual({ error: expect.any(String), columnas: matriz.columnas });
  });

  it("suma bien una columna que mezcla enteros con textos de miles colombianos como 1.187 y excluye subtotales", () => {
    const [tabla] = tablasEnCeldas(
      [
        "MUNICIPIO | SEDE | MATRÍCULA",
        "Chiquinquirá | San Isidro | 918",
        "Chiquinquirá | El Triunfo | 1.027",
        "Chiquinquirá | San José | 14",
        "Chiquinquirá | La Laguna | 1.187",
        " | Subtotal Chiquinquirá | 918",
      ].join("\n"),
      "MATRICULA",
    );
    expect(calcularTabla(tabla, { sumar: ["MATRÍCULA"] })).toMatchObject({
      filas: 4,
      sumas: { MATRÍCULA: { total: 3146, vacias: 0, noNumericas: [] } },
      filasDeTotal: ["Subtotal Chiquinquirá"],
    });
  });
});
