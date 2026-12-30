import { describe, expect, it } from "vitest";
import { celdas, encabezadosDe, MAX_TABLA, palabrasClave, tablasCon, tablasEnCeldas } from "./tablas";

const encuesta = `[Página 1]
# CONECTIVIDAD
Indicar por sede el nivel de velocidad de descarga de la conexión a Internet (baja, media o alta).

| Sede | Alta | Media | Baja | Nula |
| | | | | |
| | | | | |

[Página 2]
Indicar por sede el nivel de velocidad de descarga de la conexión a Internet (baja, media o alta).

| Sede | Alta | Media | Baja | Nula |
| Tres Esquinas | | | | X |
| Totui | | | X | |
| | | | | |

Relación de computador por alumno.

| 13 | # Computadores |
| # Estudiantes | 34 |`;

describe("tablasCon", () => {
  it("trae cada tabla que presenta el encabezado, con su página y sin filas vacías", () => {
    const tablas = tablasCon(encuesta, "Nivel de VELOCIDAD");
    expect(tablas).toHaveLength(2);
    expect(tablas[0]).toMatchObject({ pagina: 1, tabla: "| Sede | Alta | Media | Baja | Nula |" });
    expect(tablas[1].pagina).toBe(2);
    expect(tablas[1].titulo).toContain("nivel de velocidad");
    expect(tablas[1].tabla.split("\n")).toEqual(["| Sede | Alta | Media | Baja | Nula |", "| Tres Esquinas | | | | X |", "| Totui | | | X | |"]);
  });

  it("encuentra por el contenido de la tabla, sin tildes, y no repite el título de la tabla anterior", () => {
    expect(tablasCon(encuesta, "totui")).toHaveLength(1);
    const computadores = tablasCon(encuesta, "computadores estudiantes");
    expect(computadores).toHaveLength(1);
    expect(computadores[0].titulo).toBe("Relación de computador por alumno.");
    expect(tablasCon(encuesta, "relacion computador")).toHaveLength(1);
  });

  it("lee las filas de una hoja de cálculo y corta las tablas enormes", () => {
    const hoja = ["## Hoja: PORTATILES", "CÓDIGO | DESCRIPCIÓN | UMBRAL", "ETP-PT-17 | Portátil 14 pulgadas | 5300", ...Array.from({ length: 400 }, (_, i) => `FILA-${i} | relleno de la fila número ${i} | 0`)].join("\n");
    const [tabla] = tablasCon(hoja, "ETP-PT-17");
    expect(tabla.titulo).toBe("## Hoja: PORTATILES");
    expect(tabla.tabla.length).toBeLessThanOrEqual(MAX_TABLA + 100);
    expect(tabla.tabla).toMatch(/\[Tabla cortada: faltan \d+ filas\. Pide solo las que necesitas con filas\.\]$/);
    expect(tabla.tabla.split("\n")[0]).toBe("CÓDIGO | DESCRIPCIÓN | UMBRAL");
  });

  it("con filas deja el encabezado y las filas que contienen esas palabras", () => {
    const hoja = [
      "## Hoja: Sheet1",
      "MUNICIPIO | SEDE | VEL_4P | TEC_4P",
      "LA VIRGINIA | SE MANUELITA SAENZ | 100 | Radio",
      "GUÁTICA | SE LA MANUELITA | 20 | Radio",
      "LA VIRGINIA | SE ALFONSO LOPEZ | 250 | Fibra Óptica",
    ].join("\n");
    expect(tablasCon(hoja, "VEL_4P", "La Virginia")[0].tabla.split("\n")).toEqual([
      "MUNICIPIO | SEDE | VEL_4P | TEC_4P",
      "LA VIRGINIA | SE MANUELITA SAENZ | 100 | Radio",
      "LA VIRGINIA | SE ALFONSO LOPEZ | 250 | Fibra Óptica",
    ]);
    expect(tablasCon(hoja, "VEL_4P", "Santuario")).toEqual([]);
  });

  it("exige todas las palabras y no trae nada con una consulta vacía", () => {
    expect(tablasCon(encuesta, "velocidad satelital")).toEqual([]);
    expect(palabrasClave("de la con")).toEqual([]);
    expect(tablasCon(encuesta, "de la")).toEqual([]);
  });

  it("cuenta las tablas y da la primera fila de cada una, sin repetir", () => {
    expect(encabezadosDe(encuesta)).toEqual({
      tablas: 3,
      encabezados: ["| Sede | Alta | Media | Baja | Nula |", "| 13 | # Computadores |"],
    });
    expect(encabezadosDe("Sin tablas aquí.")).toEqual({ tablas: 0, encabezados: [] });
  });
});

describe("tablas partidas", () => {
  it("une una tabla que sigue en la página siguiente y omite el encabezado repetido", () => {
    const pdf = [
      "[Página 3]",
      "Sedes focalizadas",
      "MUNICIPIO | SEDE | EQUIPOS",
      "QUINCHIA | SE OPIRAMA | 4",
      "",
      "[Página 4]",
      "MUNICIPIO | SEDE | EQUIPOS",
      "QUINCHIA | SE BATERO | 6",
      "",
      "[Página 5]",
      "QUINCHIA | SE MIRACAMPOS | 2",
    ].join("\n");
    const tablas = tablasEnCeldas(pdf, "sedes focalizadas");
    expect(tablas).toHaveLength(1);
    expect(tablas[0]).toMatchObject({ pagina: 3, columnas: ["MUNICIPIO", "SEDE", "EQUIPOS"] });
    expect(tablas[0].filas.map((f) => f[1])).toEqual(["SE OPIRAMA", "SE BATERO", "SE MIRACAMPOS"]);
  });

  it("no une tablas con texto en medio ni con otras columnas", () => {
    const pdf = ["[Página 1]", "A | B | C", "1 | 2 | 3", "[Página 2]", "Otro cuadro", "A | B | C", "4 | 5 | 6", "[Página 3]", "W | X | Y | Z", "7 | 8 | 9 | 0"].join("\n");
    expect(encabezadosDe(pdf).tablas).toBe(3);
  });

  it("sigue una fila de Excel de dos celdas y conserva la celda vacía del inicio", () => {
    const hoja = ["## Hoja: Sedes", "MUNICIPIO | SEDE | EQUIPOS", "GUATICA | SE TAUMA | 5", "GUATICA | SE YARUMAL", " | SE SIN MUNICIPIO | 3"].join("\n");
    const [tabla] = tablasEnCeldas(hoja, "equipos");
    expect(tabla.filas).toEqual([["GUATICA", "SE TAUMA", "5"], ["GUATICA", "SE YARUMAL"], ["", "SE SIN MUNICIPIO", "3"]]);
    expect(celdas("| Sede | | X |")).toEqual(["Sede", "", "X"]);
  });

  it("lee un listado de dos columnas, también las filas con la segunda vacía, y separa las hojas", () => {
    const libro = ["## Hoja: Plantas", "Listado de obras", "Código | Obra", "ACV-001 | Planta", "ACV-005", "ACV-007 | Planta", "", "## Hoja: Tanques", "Código | Volumen", "ACV-001 | 20", "[Hoja recortada: se leyeron las primeras 5.000 de 7.200 filas.]"].join("\n");
    const [plantas, tanques, ...otras] = tablasEnCeldas(libro, "Código");
    expect(otras).toEqual([]);
    expect(plantas).toMatchObject({ columnas: ["Código", "Obra"], filas: [["ACV-001", "Planta"], ["ACV-005"], ["ACV-007", "Planta"]] });
    expect(plantas.titulo).toContain("Listado de obras");
    expect(tanques).toMatchObject({ columnas: ["Código", "Volumen"], filas: [["ACV-001", "20"]], recortada: true });
    expect(tablasEnCeldas(libro, "Tanques")).toHaveLength(1);
  });

  it("no toma por tabla una línea de dos partes en prosa ni en una hoja con más columnas", () => {
    expect(encabezadosDe(["Tel. 123 | Pereira", "Calle 1 | Oficina 2"].join("\n")).tablas).toBe(0);
    const hoja = ["## Hoja: Sedes", "Corte | octubre", "MUNICIPIO | SEDE | EQUIPOS", "APIA | SE LA NUBIA | 2"].join("\n");
    expect(tablasEnCeldas(hoja, "equipos")[0].columnas).toEqual(["MUNICIPIO", "SEDE", "EQUIPOS"]);
  });

  it("marca la tabla de una hoja recortada al extraer", () => {
    const hoja = ["## Hoja: Sedes", "SEDE | EQUIPOS | VEL", "SE TAUMA | 5 | 20", "[Hoja recortada: se leyeron las primeras 5.000 de 7.200 filas. No supongas el contenido del resto.]"].join("\n");
    expect(tablasEnCeldas(hoja, "equipos")[0].recortada).toBe(true);
    expect(tablasCon(hoja, "equipos")[0].tabla).toContain("Hoja recortada al extraer");
  });
});

describe("una fila de título sobre el encabezado", () => {
  const hoja = [" |  |  | PROPUESTA DE SERVICIO", "MUNICIPIO | SEDE | MATRICULA | CONCEPTO", "APIA | SE LA NUBIA | 26 | HABILITABLE", "APIA | SE PAVERO | 23 | HABILITABLE"].join("\n");

  it("usa la fila de los nombres como encabezado y deja el título aparte", () => {
    const [tabla] = tablasEnCeldas(hoja, "MATRICULA");
    expect(tabla.columnas).toEqual(["MUNICIPIO", "SEDE", "MATRICULA", "CONCEPTO"]);
    expect(tabla.filas).toHaveLength(2);
    expect(tabla.titulo).toContain("PROPUESTA DE SERVICIO");
  });

  it("no toma una fila de datos por encabezado", () => {
    const [tabla] = tablasEnCeldas([" |  |  | TOTAL", "APIA | SE LA NUBIA | 26 | 3"].join("\n"), "TOTAL");
    expect(tabla.filas).toHaveLength(1);
  });
});
