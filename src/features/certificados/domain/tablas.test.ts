import { describe, expect, it } from "vitest";
import type { ColumnaTablaDeDatos, TablaDeDatos } from "@/db/schema";
import { sinNombres, alMunicipioDelDocumento, sinMunicipioDelAmbito, armarTablaDeDatos, cifra, tablaSinRecortar, type Fuente } from "./tablas";

const anexo: Fuente = {
  columnas: ["No.", "Municipio", "Institución educativa", "Código DANE sede", "Sede", "Zona", "Matrícula", "Habitabilidad"],
  filas: [
    [1, "Apía", "IE SANTO TOMAS", "166045000023", "SE PRINCIPAL", "URBANA", 453, "Habitable (Verde)"],
    [2, "Apía", "IE SANTO TOMAS", "166045000287", "SE SANTA INES", "URBANA", 18, "Uso restringido (Amarillo)"],
    [3, "Apía", "CE JORDANIA", "266045000681", "SE JORDANIA", "RURAL", 30, null],
    [4, "Balboa", "IE TAMBORES", "266075000022", "SE TAMBORES", "RURAL", 1200, "No habitable (Rojo)"],
  ],
};

const col = (titulo: string, tipo: ColumnaTablaDeDatos["tipo"], columna: string | null = null, valores: string[] | null = null): ColumnaTablaDeDatos => ({ titulo, tipo, columna, valores });

const spec = (s: Partial<TablaDeDatos>): TablaDeDatos => ({ origen: null, filtro: [], agruparPor: [], ordenarPor: [], columnas: [], total: false, ...s });

describe("armarTablaDeDatos", () => {
  it("agrupa por municipio y establecimiento, cuenta por zona, suma la matrícula y cierra con el total", () => {
    const tabla = armarTablaDeDatos(
      anexo,
      spec({
        agruparPor: ["Municipio", "Institución educativa"],
        columnas: [
          col("Municipio", "valor", "Municipio"),
          col("Establecimiento", "valor", "Institución educativa"),
          col("Sedes", "contar"),
          col("Urbanas", "contarSi", "Zona", ["Urbana"]),
          col("Rurales", "contarSi", "Zona", ["Rural"]),
          col("Matrícula", "sumar", "Matrícula"),
        ],
        total: true,
      }),
      "",
    );
    expect(tabla).toEqual({
      columnas: ["Municipio", "Establecimiento", "Sedes", "Urbanas", "Rurales", "Matrícula"],
      filas: [
        ["Apía", "CE JORDANIA", "1", "0", "1", "30"],
        ["Apía", "IE SANTO TOMAS", "2", "2", "0", "471"],
        ["Balboa", "IE TAMBORES", "1", "0", "1", "1.200"],
        ["Total", "", "4", "2", "2", "1.701"],
      ],
      filasDeDatos: 4,
    });
  });

  it("filtra por el ámbito del documento sin importar tildes, numera y deja columnas para la entidad", () => {
    const tabla = armarTablaDeDatos(
      anexo,
      spec({
        filtro: [{ columna: "municipio", valores: ["{ambito}"] }],
        ordenarPor: ["Sede"],
        columnas: [col("No.", "numero"), col("Sede", "valor", "Sede"), col("Código DANE sede", "valor", "Código DANE sede"), col("Docentes", "vacia")],
      }),
      "APIA",
    );
    expect(tabla).toMatchObject({
      filas: [
        ["1", "SE JORDANIA", "266045000681", "[ ]"],
        ["2", "SE PRINCIPAL", "166045000023", "[ ]"],
        ["3", "SE SANTA INES", "166045000287", "[ ]"],
      ],
      filasDeDatos: 3,
    });
  });

  it("cuenta valores distintos y las celdas vacías como (vacío)", () => {
    const tabla = armarTablaDeDatos(
      anexo,
      spec({
        agruparPor: ["Municipio"],
        columnas: [col("Municipio", "valor", "Municipio"), col("Establecimientos", "distintos", "Institución educativa"), col("Sin concepto", "contarSi", "Habitabilidad", ["(vacío)"])],
        total: true,
      }),
      "",
    );
    expect(tabla).toMatchObject({ filas: [["Apía", "2", "1"], ["Balboa", "1", "0"], ["Total", "3", "1"]] });
  });

  it("dice qué columnas no existen y cuáles hay", () => {
    expect(armarTablaDeDatos(anexo, spec({ columnas: [col("X", "valor", "Coordenadas")] }), "")).toEqual({
      error: expect.stringMatching(/Coordenadas.*Columnas: No\., Municipio/),
    });
  });
});

describe("cifra", () => {
  it("lee números y cifras escritas en formato colombiano o inglés", () => {
    expect(cifra(12)).toBe(12);
    expect(cifra("1.534")).toBe(1534);
    expect(cifra("30.216")).toBe(30216);
    expect(cifra("12,5")).toBe(12.5);
    expect(cifra("5.108863")).toBeCloseTo(5.108863);
    expect(cifra("SE 12")).toBeNull();
  });
});

it("liga el filtro por municipio al del documento aunque la tabla citada sea de otro", () => {
  const spec = { origen: null, filtro: [{ columna: "Municipio", valores: ["PUEBLO RICO"] }, { columna: "Zona", valores: ["URBANA"] }], agruparPor: [], ordenarPor: [], columnas: [], total: false } as unknown as TablaDeDatos;
  expect(alMunicipioDelDocumento(spec).filtro).toEqual([{ columna: "Municipio", valores: ["{ambito}"] }, { columna: "Zona", valores: ["URBANA"] }]);
});

it("no agrega un total vacío y reconoce una tabla que solo trae cifras", () => {
  const fuente = { columnas: ["Sede"], filas: [["A"], ["B"]] };
  const spec = (tipo: "valor" | "contar") => ({ origen: null, filtro: [], agruparPor: [], ordenarPor: [], columnas: [{ tipo, titulo: "X", columna: "Sede", valores: null }], total: true });
  const nombres = armarTablaDeDatos(fuente, spec("valor"), "");
  const cifras = armarTablaDeDatos(fuente, { ...spec("contar"), total: false }, "");
  if ("error" in nombres || "error" in cifras) throw new Error("no se armó");
  expect(nombres.filas).toEqual([["A"], ["B"]]);
  expect(sinNombres(nombres)).toBe(false);
  expect(sinNombres(cifras)).toBe(true);
  expect(sinNombres({ columnas: ["Componente", "Valor"], filas: [["[ ]", "[$ ]"], ["[ ]", "[$ ]"]] })).toBe(true);
});

it("una cotización lleva las sedes de todos los municipios", () => {
  const fuente = { columnas: ["MUNICIPIO", "SEDE", "ZONA", "EQUIPOS"], filas: [["Balboa", "B", "RURAL", 3], ["Apía", "A", "RURAL", 5], ["Apía", "C", "URBANA", 1]] };
  const spec: TablaDeDatos = {
    origen: null,
    filtro: [{ columna: "MUNICIPIO", valores: ["{ambito}"] }, { columna: "ZONA", valores: ["RURAL"] }],
    agruparPor: ["SEDE"],
    ordenarPor: ["SEDE"],
    columnas: [{ titulo: "Sede", tipo: "valor", columna: "SEDE", valores: null }, { titulo: "Equipos", tipo: "sumar", columna: "EQUIPOS", valores: null }],
    total: true,
  };
  expect(armarTablaDeDatos(fuente, sinMunicipioDelAmbito(spec), "Equipos de cómputo")).toMatchObject({
    columnas: ["Municipio", "Sede", "Equipos"],
    filas: [["Apía", "A", "5"], ["Balboa", "B", "3"], ["Total", "", "8"]],
  });
  const sinFiltro = { ...spec, filtro: [] };
  expect(sinMunicipioDelAmbito(sinFiltro)).toBe(sinFiltro);
});

it("cambia una relación recortada a unos municipios por la completa, salvo que se citen varias partes", () => {
  const tabla = (municipios: string[]): TablaDeDatos => ({
    origen: { documento: "Portatiles.xlsx", hoja: null },
    filtro: municipios.length ? [{ columna: "MUNICIPIO", valores: municipios }] : [],
    agruparPor: [],
    ordenarPor: [],
    columnas: [{ titulo: "Sede", tipo: "valor", columna: "SEDE", valores: null }],
    total: false,
  });
  const tablas = { T1: tabla([]), T2: tabla(["GUATICA"]), T3: tabla(["APIA"]) };
  expect(tablaSinRecortar("T2", tablas, ["T2"])).toBe("T1");
  expect(tablaSinRecortar("T2", tablas, ["T2", "T3"])).toBe("T2");
  expect(tablaSinRecortar("T1", tablas, ["T1"])).toBe("T1");
  expect(tablaSinRecortar("T2", { T2: tablas.T2 }, ["T2"])).toBe("T2");
});

it("cuenta y filtra las sedes que reciben un componente, sin las vacías ni las de cero", () => {
  const fuente: Fuente = { columnas: ["Municipio", "Portátiles"], filas: [["Apía", 4], ["Apía", 4], ["Apía", null], ["Guática", 0], ["Guática", "Cantidad por confirmar"]] };
  const columnas = [col("Municipio", "valor", "Municipio"), col("Sedes", "contarSi", "Portátiles", ["(con dato)"]), col("Portátiles", "sumar", "Portátiles")];
  expect(armarTablaDeDatos(fuente, spec({ agruparPor: ["Municipio"], columnas, total: true }), "")).toMatchObject({ filas: [["Apía", "2", "8"], ["Guática", "1", "0"], ["Total", "3", "8"]] });
  expect(armarTablaDeDatos(fuente, spec({ filtro: [{ columna: "Portátiles", valores: ["(con dato)"] }], columnas }), "")).toMatchObject({ filasDeDatos: 3 });
});
