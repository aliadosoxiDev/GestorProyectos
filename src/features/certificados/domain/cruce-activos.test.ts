import { describe, expect, it } from "vitest";
import type { FuenteCruce, NumeralCertificado } from "@/db/schema";
import type { TablaAnexo } from "./anexo";
import { claveDelAnexo, cruzarLibro, hojasCruzables, niegaOtrasFuentes, notaDeOtrasFuentes, otrasFuentes, ponerOtrasFuentes, textoCruces, textoOtrasFuentes, type CruceHecho } from "./cruce-activos";

const anexo: TablaAnexo = {
  titulo: "Anexo A",
  columnas: ["No.", "Municipio", "Código DANE sede", "Sede"],
  filas: [
    [1, "Mistrató", "166456000199", "LA FLORIDA"],
    [2, "Mistrató", "166456000200", "SAN ISIDRO"],
    [3, "Apía", "166045000023", "SANTO TOMÁS"],
  ],
  avisos: [],
};
const fuente: FuenteCruce = { titulo: "Otra intervención", clase: "financiacion", documento: "Matriz.xlsx", hoja: null, claveAnexo: ["Código DANE sede"], clave: ["DANE_ANTERIOR"], columna: "INTERVENCIONES" };
const hoja = (filas: (string | number | null)[][]) => [{ nombre: "Hoja1", filas: [["NOTAS"], ["CODIGO_DANE", "DANE_ANTERIOR", "INTERVENCIONES", "EQUIPOS"], ...filas] }];
const filas = [
  ["166456000199", 166456000199, "EDUR_ REGALIAS", 4],
  ["166456000199", "166456000200", "0", 0],
  ["166045000023", "166045000023", null, "3"],
  ["166999000001", "166999000001", "GOBERNACION", 9],
];
const hecho = (f: Partial<FuenteCruce> = {}) => cruzarLibro(anexo, { ...fuente, ...f }, hoja(filas)) as CruceHecho;

describe("cruzarLibro", () => {
  it("une por el código de la sede, como número o texto, y no cuenta el 0 ni lo vacío", () => {
    const { cruce, datos } = hecho();
    expect([...datos]).toEqual([[0, "EDUR REGALIAS"]]);
    expect(cruce).toMatchObject({ por: "codigo", activos: 3, conDato: 1, sinFila: 0, ajenas: 1, suma: null, valores: [{ valor: "EDUR REGALIAS", activos: 1 }] });
    expect(cruce.porMunicipio).toEqual([{ municipio: "Apía", activos: 1, conDato: 0, suma: null }, { municipio: "Mistrató", activos: 2, conDato: 1, suma: null }]);
  });

  it("suma las cifras por municipio", () => {
    expect(hecho({ columna: "EQUIPOS", clase: "otro" }).cruce).toMatchObject({ conDato: 2, suma: 7, valores: [] });
  });

  it("rechaza el código de la institución y una clave que no es de las sedes", () => {
    expect(cruzarLibro(anexo, { ...fuente, clave: ["CODIGO_DANE"] }, hoja(filas))).toMatchObject({ error: expect.stringContaining("repetidos con datos distintos") });
    expect(cruzarLibro(anexo, fuente, hoja([["1", "166999000001", "X", 1]]))).toMatchObject({ error: expect.stringContaining("Ningún valor") });
    expect(cruzarLibro({ ...anexo, columnas: ["No.", "Municipio", "Código", "Sede"] }, fuente, hoja(filas))).toHaveProperty("error");
  });
});

describe("hojasCruzables", () => {
  it("da la clave que no se repite y las columnas con datos, sin las que solo identifican", () => {
    const [h] = hojasCruzables(anexo, hoja(filas));
    expect(h).toEqual({
      hoja: "Hoja1",
      por: "codigo",
      claveAnexo: ["Código DANE sede"],
      clave: ["DANE_ANTERIOR"],
      activos: 3,
      columnas: [
        { columna: "INTERVENCIONES", conDato: 1, ejemplos: ["EDUR REGALIAS"] },
        { columna: "EQUIPOS", conDato: 2, ejemplos: ["3", "4"] },
      ],
    });
  });

  it("encuentra la tabla de sedes aunque la hoja empiece con otros cuadros", () => {
    const [h] = hojasCruzables(anexo, [{ nombre: "Cuadro", filas: [["RESUMEN", "CANTIDAD", "META"], ["TABLETS", 40, 50], [], ...hoja(filas)[0].filas] }]);
    expect(h).toMatchObject({ clave: ["DANE_ANTERIOR"], activos: 3 });
  });

  it("omite las hojas sin códigos de las sedes", () => {
    expect(hojasCruzables(anexo, hoja([["1", "166999000001", "X", 1]]))).toEqual([]);
  });
});

describe("otras fuentes en los certificados", () => {
  const numeral = (titulo: string): NumeralCertificado => ({ titulo, seccion: false, parrafos: ["Texto."], tabla: null, tablaDeDatos: null, notas: [], vinetas: [] });
  const numerales = [numeral("1. Financiación exclusivamente por Obras por Impuestos"), numeral("2. Servicios públicos")];

  it("el alcalde lo dice de su municipio y lo deja por confirmar", () => {
    const otras = otrasFuentes(anexo, [hecho()], "MISTRATO")!;
    const [financiacion, servicios] = ponerOtrasFuentes(numerales, "alcalde", otras);
    expect(financiacion.notas[0]).toMatch(/1 de las 2 sedes.*\[Confirmar/);
    expect(servicios.notas).toEqual([]);
    expect(notaDeOtrasFuentes(otras)).toContain("LA FLORIDA (166456000199), EDUR REGALIAS");
  });

  it("avisa si el numeral niega lo que registra el expediente, no si habla del proyecto", () => {
    const con = (texto: string) => niegaOtrasFuentes([{ ...numerales[0], parrafos: [texto] }], "alcalde", otrasFuentes(anexo, [hecho()], "Mistrató"));
    expect(con("Las sedes no están siendo ni han sido financiadas con otras fuentes de recursos.")).toHaveLength(1);
    expect(con("El proyecto no cuenta con otras fuentes de financiación de la entidad.")).toEqual([]);
  });

  it("quita la frase con que el modelo ya lo contó y conserva lo demás", () => {
    const conFrase = [{ ...numerales[0], parrafos: ["El proyecto se financia con Obras por Impuestos. El expediente registra, sin embargo, otra intervención en 1 sede."] }];
    const [n] = ponerOtrasFuentes(conFrase, "alcalde", otrasFuentes(anexo, [hecho()], "Mistrató"));
    expect(n.parrafos).toEqual(["El proyecto se financia con Obras por Impuestos."]);
    expect(n.notas).toHaveLength(1);
  });

  it("no agrega nada si el municipio no tiene, si no se cruzó o si el documento no habla de eso", () => {
    const sinSedes = otrasFuentes(anexo, [hecho()], "Apía");
    expect(ponerOtrasFuentes(numerales, "alcalde", sinSedes)).toEqual(numerales);
    expect(textoOtrasFuentes("alcalde", sinSedes)).toContain("no encontró sedes de Apía");
    expect(otrasFuentes(anexo, [hecho({ clase: "otro" })], "")).toBeNull();
    expect(ponerOtrasFuentes(numerales, "planeacion", otrasFuentes(anexo, [hecho()], ""))).toEqual(numerales);
  });

  it("da las cifras del municipio del documento", () => {
    const { cruce } = hecho({ columna: "EQUIPOS", titulo: "Equipos", clase: "otro" });
    expect(textoCruces([cruce], "Mistrató")).toContain("1 de 2 sedes tienen el dato, suman 4");
    expect(textoCruces([cruce], "")).toContain("2 de 3 sedes tienen el dato, suman 7");
    expect(textoCruces([], "")).toBe("");
  });
});

describe("otros sectores", () => {
  const tablaDe = (columnas: string[], filas: (string | number | null)[][]): TablaAnexo => ({ titulo: "Anexo A", columnas: ["No.", ...columnas], filas: filas.map((f, i) => [i + 1, ...f]), avisos: [] });
  const libro = (...filas: (string | number | null)[][]) => [{ nombre: "Hoja1", filas }];

  it("salud: cruza por el código de habilitación aunque Excel le quite los ceros y los guiones", () => {
    const salud = tablaDe(["Municipio", "Código de habilitación", "Puesto de salud"], [["Tadó", "05787-00012-01", "PLAYA DE ORO"], ["Lloró", "05413-00034-02", "LA VUELTA"]]);
    expect(claveDelAnexo(salud)).toEqual({ por: "codigo", columnas: ["Código de habilitación"] });
    const hojas = libro(["MUNICIPIO", "COD_HABILITACION", "CONVENIO"], ["TADO", 57870001201, "Regalías 2025"], ["LLORO", 54130003402, "No"]);
    const [h] = hojasCruzables(salud, hojas);
    expect(h).toMatchObject({ por: "codigo", clave: ["COD_HABILITACION"], activos: 2 });
    const r = cruzarLibro(salud, { ...fuente, claveAnexo: h.claveAnexo, clave: h.clave, columna: "CONVENIO" }, hojas) as CruceHecho;
    expect(r.cruce).toMatchObject({ por: "codigo", conDato: 1, unidad: { varios: "activos" } });
    const otras = otrasFuentes(salud, [r], "")!;
    expect(notaDeOtrasFuentes(otras)).toContain("1 de los 2 activos del proyecto");
    expect(notaDeOtrasFuentes(otras)).toContain("PLAYA DE ORO (05787-00012-01), Regalías 2025");
  });

  const agua = tablaDe(["Municipio", "Acueducto", "Usuarios"], [["Apía", "Acueducto San José", 1200], ["Balboa", "Acueducto San José", 3400], ["Balboa", "El Tambo", 5100]]);
  const cuadro = libro(["Municipio", "Nombre del sistema", "Fuente"], ["APIA", "ACUEDUCTO SAN JOSE", "Gobernación"], ["BALBOA", "Acueducto San Jose Obrero", "Gobernación"], ["BALBOA", "Acueducto Tambo", "Cooperación"]);
  const porNombre = { ...fuente, claveAnexo: ["Municipio", "Acueducto"], clave: ["Municipio", "Nombre del sistema"], columna: "Fuente" };

  it("agua, sin código: cruza por municipio y nombre igual, y lo deja por verificar", () => {
    expect(claveDelAnexo(agua)).toEqual({ por: "nombre", columnas: ["Municipio", "Acueducto"] });
    const r = cruzarLibro(agua, porNombre, cuadro) as CruceHecho;
    // "San José Obrero" se parece, pero no es el mismo.
    expect([...r.datos]).toEqual([[0, "Gobernación"], [2, "Cooperación"]]);
    expect(r.cruce).toMatchObject({ por: "nombre", sinFila: 1, ajenas: 1 });
    expect(textoCruces([r.cruce], "Balboa")).toContain("por verificar");
    expect(notaDeOtrasFuentes(otrasFuentes(agua, [r], "")!)).toContain("compruebe que sea el mismo activo");
  });

  it("por nombre pide el municipio y no cruza los que se repiten", () => {
    expect(cruzarLibro(agua, { ...porNombre, claveAnexo: ["Acueducto"], clave: ["Nombre del sistema"] }, cuadro)).toMatchObject({ error: expect.stringContaining("agrega el municipio") });
    const repetido = tablaDe(["Municipio", "Predio"], [["Apía", "La Esperanza"], ["Apía", "La Esperanza"], ["Apía", "El Cedro"]]);
    const r = cruzarLibro(repetido, { ...porNombre, claveAnexo: ["Municipio", "Predio"], clave: ["Municipio", "Predio"], columna: "Fuente" }, libro(["Municipio", "Predio", "Fuente"], ["Apía", "La Esperanza", "Gobernación"], ["Apía", "El Cedro", "Regalías"])) as CruceHecho;
    expect(r.cruce).toMatchObject({ conDato: 1, dudosos: 2, unidad: { varios: "predios" } });
  });

  it("no toma una cifra ni el nombre de un grupo como identificador", () => {
    expect(claveDelAnexo(tablaDe(["Municipio", "Usuarios"], [["Apía", 1200], ["Balboa", 3400]]))).toBeNull();
    expect(claveDelAnexo(tablaDe(["Municipio", "Institución"], [["Apía", "IE A"], ["Apía", "IE A"], ["Apía", "IE A"]]))).toBeNull();
  });
});
