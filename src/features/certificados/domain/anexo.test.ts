import { describe, expect, it } from "vitest";
import type { FuenteAnexo } from "@/db/schema";
import { claveEncabezado, encabezadosDelLibro, fuenteDeLibro, ubicarTabla, valorAnexo, type Hoja } from "@/lib/libros";
import { armarAnexo, textoFiltro } from "./anexo";

const seguimiento: Hoja = {
  nombre: "Hoja1",
  filas: [
    [],
    ["MUNICIPIO", "CODIGO_DANE", "SEDE", "Habitabilidad transcrita"],
    ["APIA", 166045000123, "SE GUARNE", "No habitable (Rojo)"],
    ["BALBOA", 266075000456, "SE LA BODEGA", "Habitable (Verde)"],
    [null, null, null, null],
    ["TOTAL", null, "2", null],
  ],
};
const resumen: Hoja = { nombre: "Resumen", filas: [["Municipio", "Sedes"], ["APIA", 1]] };
const coordenadas: Hoja = {
  nombre: "Hoja1",
  filas: [
    ["CODIGO_DANE", "GEOREFERENCIACION"],
    ["166045000123", "4.89,-75.88"],
  ],
};

const fuente: FuenteAnexo = {
  titulo: "Anexo A. Sedes",
  documento: "Seguimiento.xlsx",
  hoja: null,
  columnas: [
    { titulo: "Municipio", origen: "MUNICIPIO" },
    { titulo: "Código DANE", origen: "Codigo_Dane" },
    { titulo: "Sede", origen: "SEDE" },
    { titulo: "Habitabilidad", origen: "habitabilidad transcrita" },
  ],
  complemento: null,
  columnaParaLaEntidad: "Validación de la entidad",
};

describe("armarAnexo", () => {
  it("copia todas las filas con las columnas pedidas, sin vacías ni totales, y suma la columna para la entidad", () => {
    const tabla = armarAnexo(fuente, [resumen, seguimiento], null);
    if ("error" in tabla) throw new Error(tabla.error);
    expect(tabla.columnas).toEqual(["No.", "Municipio", "Código DANE", "Sede", "Habitabilidad", "Validación de la entidad"]);
    expect(tabla.filas).toEqual([
      [1, "APIA", "166045000123", "SE GUARNE", "No habitable (Rojo)", null],
      [2, "BALBOA", "266075000456", "SE LA BODEGA", "Habitable (Verde)", null],
    ]);
  });

  it("une el complemento por la clave aunque un libro tenga el código como número y el otro como texto", () => {
    const conComplemento: FuenteAnexo = {
      ...fuente,
      complemento: {
        documento: "Coordenadas.xlsx",
        hoja: null,
        clave: ["CODIGO_DANE"],
        claveComplemento: ["CODIGO_DANE"],
        columnas: [{ titulo: "Coordenadas", origen: "GEOREFERENCIACION" }],
      },
    };
    const tabla = armarAnexo(conComplemento, [seguimiento], [coordenadas]);
    if ("error" in tabla) throw new Error(tabla.error);
    expect(tabla.filas.map((f) => f[5])).toEqual(["4.89,-75.88", null]);
    expect(tabla.avisos).toEqual(["1 filas no tienen pareja en Coordenadas.xlsx: sus columnas quedaron vacías."]);
  });

  it("dice qué columna falta o qué hoja no existe", () => {
    const mala = { ...fuente, columnas: [...fuente.columnas, { titulo: "X", origen: "NO EXISTE" }] };
    expect(armarAnexo(mala, [seguimiento], null)).toEqual({ error: expect.stringContaining("NO EXISTE") });
    expect(ubicarTabla([seguimiento], "Otra", ["SEDE"])).toEqual({ error: expect.stringContaining("Hojas: Hoja1") });
  });
});

describe("valores", () => {
  it("pasa a texto los enteros largos y limpia vacíos", () => {
    expect(valorAnexo(166045000123)).toBe("166045000123");
    expect(valorAnexo(610)).toBe(610);
    expect(valorAnexo("  ")).toBeNull();
    expect(valorAnexo(true)).toBe("Sí");
    expect(claveEncabezado(" Código\nDANE ")).toBe("codigo dane");
  });
});

describe("encabezadosDelLibro", () => {
  it("toma la primera fila con texto como encabezado y cuenta las filas con datos", () => {
    expect(encabezadosDelLibro([seguimiento])).toEqual([
      { hoja: "Hoja1", filaEncabezado: 2, encabezados: ["MUNICIPIO", "CODIGO_DANE", "SEDE", "Habitabilidad transcrita"], filas: 3 },
    ]);
  });

  it("reconoce un listado de dos columnas, pero no los datos sueltos sobre una tabla más ancha", () => {
    const listado = { nombre: "Plantas", filas: [["Obras priorizadas", null], ["Código", "Cantidad"], ["ACV-001", 2], ["ACV-005", null]] };
    const ancha = { nombre: "Sedes", filas: [["Corte", "octubre"], ["Municipio", "Sede", "Equipos"], ["Apía", "La Nubia", 2]] };
    expect(encabezadosDelLibro([listado, ancha])).toEqual([
      { hoja: "Plantas", encimaDeLaTabla: "Obras priorizadas", filaEncabezado: 2, encabezados: ["Código", "Cantidad"], filas: 2 },
      { hoja: "Sedes", encimaDeLaTabla: "Corte | octubre", filaEncabezado: 2, encabezados: ["Municipio", "Sede", "Equipos"], filas: 1 },
    ]);
  });
});

describe("fuenteDeLibro", () => {
  it("toma la tabla donde están las columnas pedidas, con todas sus columnas y sin totales", () => {
    expect(fuenteDeLibro([resumen, seguimiento], null, ["SEDE"])).toEqual({
      columnas: ["MUNICIPIO", "CODIGO_DANE", "SEDE", "Habitabilidad transcrita"],
      filas: [
        ["APIA", "166045000123", "SE GUARNE", "No habitable (Rojo)"],
        ["BALBOA", "266075000456", "SE LA BODEGA", "Habitable (Verde)"],
      ],
    });
    expect(fuenteDeLibro([seguimiento], null, ["NADA"])).toEqual({ error: expect.stringContaining("NADA") });
  });
});

it("no asigna el estado de otra sede con claves incompletas o repetidas en cualquiera de los libros", () => {
  const complemento = { documento: "Estado.xlsx", hoja: null, clave: ["Código"], claveComplemento: ["Código"], columnas: [{ origen: "Uso", titulo: "Uso" }] };
  const principal = { nombre: "Sedes", filas: [["Sede", "Código"], ["A", null], ["B", ""], ["C", 1], ["D", 2], ["E", 2], ["F", 3]] };
  const uso = { nombre: "Uso", filas: [["Código", "Uso"], [null, "Verde"], [1, "Rojo"], ["1", "Verde"], [2, "Rojo"], [3, "Verde"]] };
  const tabla = armarAnexo({ ...fuente, columnas: [{ origen: "Sede", titulo: "Sede" }], complemento }, [principal], [uso]);
  if ("error" in tabla) throw new Error(tabla.error);
  expect(tabla.filas.map(f => f[2])).toEqual([null, null, null, null, null, "Verde"]);
  expect(tabla.avisos.join(" ")).toMatch(/clave incompleta.*2 claves ambiguas/);
});

it("evita confundir la institución con la sede en matrices con dos códigos DANE", () => {
  const hojas = [{ nombre: "Sedes", filas: [
    ["CODIGO_DANE", "DANE_ANTERIOR", "SEDE"],
    ["166045000023", "166045000287", "Santa Inés"],
  ] }];
  const codigo = { titulo: "Código DANE sede", origen: "CODIGO_DANE" };
  expect(armarAnexo({ ...fuente, columnas: [codigo] }, hojas, null)).toHaveProperty("error");
  expect(armarAnexo({ ...fuente, columnas: [{ ...codigo, origen: "DANE_ANTERIOR" }] }, hojas, null))
    .toMatchObject({ filas: [[1, "166045000287", null]] });
  // DeepSeek titula "de la sede" y repetía la misma definición hasta agotar los pasos.
  const dos = [{ titulo: "Código DANE de la institución", origen: "CODIGO_DANE" }, { titulo: "Código DANE de la sede", origen: "DANE_ANTERIOR" }];
  expect(armarAnexo({ ...fuente, columnas: dos }, hojas, null))
    .toMatchObject({ columnas: ["No.", "Código DANE de la institución", "Código DANE sede", expect.anything()], filas: [[1, "166045000023", "166045000287", null]] });
  const cruzados = [{ titulo: "Código DANE sede", origen: "CODIGO_DANE" }, { titulo: "Código anterior", origen: "DANE_ANTERIOR" }];
  expect(armarAnexo({ ...fuente, columnas: cruzados }, hojas, null)).toMatchObject({ columnas: ["No.", "Código DANE institución", "Código DANE sede", expect.anything()] });
});

describe("filtro del anexo", () => {
  const conUso: FuenteAnexo = {
    ...fuente,
    complemento: { documento: "Uso.xlsx", hoja: null, clave: ["CODIGO_DANE"], claveComplemento: ["CODIGO"], columnas: [{ titulo: "Zona", origen: "ZONA" }] },
  };
  const uso: Hoja = { nombre: "Uso", filas: [["CODIGO", "ZONA"], ["266075000456", "Rural"]] };

  it("deja solo las filas pedidas, por el título o el encabezado, y las numera de nuevo", () => {
    for (const columna of ["Habitabilidad", "HABITABILIDAD TRANSCRITA"]) {
      const tabla = armarAnexo({ ...fuente, filtro: [{ columna, valores: ["habitable (verde)"] }] }, [seguimiento], null);
      expect(tabla).toMatchObject({ filas: [[1, "BALBOA", "266075000456", "SE LA BODEGA", "Habitable (Verde)", null]] });
    }
    const porCodigo = armarAnexo({ ...fuente, filtro: [{ columna: "Código DANE", valores: ["166045000123"] }] }, [seguimiento], null);
    expect(porCodigo).toMatchObject({ filas: [[1, "APIA", "166045000123", "SE GUARNE", "No habitable (Rojo)", null]] });
  });

  it("no avisa del complemento por filas que no entran, y filtra también por sus columnas", () => {
    const verdes = armarAnexo({ ...conUso, filtro: [{ columna: "Habitabilidad", valores: ["Habitable (Verde)"] }] }, [seguimiento], [uso]);
    expect(verdes).toMatchObject({ filas: [expect.arrayContaining(["BALBOA", "Rural"])], avisos: [] });
    const rurales = { ...conUso, filtro: [{ columna: "Zona", valores: ["Rural"] }] };
    expect(armarAnexo(rurales, [seguimiento], [uso])).toMatchObject({ filas: [expect.arrayContaining(["BALBOA", "Rural"])] });
    expect(armarAnexo(rurales, [seguimiento], null)).toEqual({ error: expect.stringContaining("No se pudo filtrar") });
  });

  it("falla con los valores reales en vez de dejar sedes por fuera sin avisar", () => {
    const con = (filtro: FuenteAnexo["filtro"]) => armarAnexo({ ...fuente, filtro }, [seguimiento], null);
    expect(con([{ columna: "Habitabilidad", valores: ["Habitable (Verde)", "Verde"] }])).toEqual({ error: expect.stringMatching(/no están: Verde\. La columna tiene: No habitable \(Rojo\) \| Habitable \(Verde\)/) });
    expect(con([{ columna: "Color", valores: ["Verde"] }])).toEqual({ error: expect.stringContaining('"Color"') });
    expect(con([{ columna: "Municipio", valores: ["Apía"] }, { columna: "Habitabilidad", valores: ["Habitable (Verde)"] }])).toEqual({ error: expect.stringContaining("Ninguna fila") });
    expect(con([])).toMatchObject({ filas: [expect.anything(), expect.anything()] });
  });

  it("dice con el título de la columna qué filas entraron", () => {
    expect(textoFiltro({ ...fuente, filtro: [{ columna: "Habitabilidad transcrita", valores: ["Habitable (Verde)"] }] })).toBe("Habitabilidad: Habitable (Verde)");
    expect(textoFiltro(fuente)).toBeUndefined();
  });
});
