import { describe, expect, it } from "vitest";
import type { CertificadoRedactado, NumeralCertificado } from "@/db/schema";
import { cifrasPorMunicipio, codigosAjenos, codigosDesconocidos, conNumeros, errorDeNota, erroresDeForma, limpiarForma, municipiosDelAnexo, seccionesEnSuLugar } from "./forma";

const numeral = (n: Partial<NumeralCertificado>): NumeralCertificado => ({ titulo: "", parrafos: [], tabla: null, notas: [], vinetas: [], ...n });

const certificado = (c: Partial<CertificadoRedactado>): CertificadoRedactado => ({
  membrete: "[Membrete de la Gobernación de Risaralda]",
  lugarYFecha: "Pereira, [día] de [mes] de [año]",
  destinatario: [],
  referencia: null,
  quienCertifica: "EL GOBERNADOR",
  verbo: "CERTIFICA",
  verboDespuesDeFicha: false,
  introduccion: [],
  ficha: [],
  numerales: [],
  cierre: [],
  firmas: [{ nombre: "[NOMBRE COMPLETO]", cargo: "Gobernador", entidad: "Departamento de Risaralda" }],
  notaParaLaEntidad: "",
  ...c,
});

const PARRAFO = "En calidad de Alcalde del Municipio de Apía, respecto del siguiente proyecto, a ejecutarse en municipios del ámbito territorial.";

describe("errores de forma del documento", () => {
  it("acepta un documento bien armado", () => {
    const c = certificado({ introduccion: [PARRAFO], numerales: [numeral({ titulo: "1. Financiación.", parrafos: ["Que el proyecto no tiene otras fuentes."] })] });
    expect(erroresDeForma(c)).toEqual([]);
  });

  it("encuentra numerales sin texto aunque la introducción tenga", () => {
    const c = certificado({
      introduccion: [PARRAFO],
      numerales: [numeral({ titulo: "1. Financiación exclusiva por Obras por Impuestos" }), numeral({ titulo: "ELEMENTOS REQUERIDOS", seccion: true })],
    });
    expect(erroresDeForma(c)).toEqual(['El numeral "1. Financiación exclusiva por Obras por Impuestos" no tiene texto. Escribe su contenido completo.']);
  });

  it("deja el membrete en una línea y sin el verbo que se cuela al final", () => {
    const c = certificado({ membrete: "LA SECRETARÍA DE PLANEACIÓN DE PUEBLO RICO\nY LA AUTORIDAD ÉTNICA\nHACEN CONSTAR QUE:" });
    expect(limpiarForma(c, []).membrete).toBe("LA SECRETARÍA DE PLANEACIÓN DE PUEBLO RICO Y LA AUTORIDAD ÉTNICA");
  });

  it("encuentra el documento metido en el membrete ", () => {
    const c = certificado({ membrete: `GOBERNACIÓN DE RISARALDA ${"texto ".repeat(60)}` });
    const errores = erroresDeForma(c).join("\n");
    expect(errores).toMatch(/El membrete tiene \d+ caracteres/);
  });

  it("encuentra párrafos repetidos entre partes y filas repetidas en la ficha", () => {
    const c = certificado({
      introduccion: [PARRAFO],
      numerales: [numeral({ titulo: "1. Ámbito.", parrafos: [PARRAFO] })],
      ficha: [
        { dato: "Localización", detalle: "Risaralda" },
        { dato: "Localización", detalle: "Apía" },
        { dato: "Nombre del proyecto (MGA)", detalle: "" },
      ],
    });
    const errores = erroresDeForma(c).join("\n");
    expect(errores).toMatch(/El numeral "1. Ámbito." repite un párrafo de la introducción/);
    expect(errores).toMatch(/La ficha tiene 2 filas "Localización"/);
    expect(errores).toMatch(/La fila "Nombre del proyecto \(MGA\)" de la ficha está vacía/);
  });

  it("encuentra markdown, restos del trabajo del modelo y otros alfabetos", () => {
    const c = certificado({
      ficha: [{ dato: "Población en Apía", detalle: "[ver tabla T7, columna Matrícula]" }],
      numerales: [
        numeral({ titulo: "4. Diagnóstico.", parrafos: ["| Municipio | Sedes |\n| :--- | :--- |", "2.300 terminales, así理解为 1.600 de escritorio."] }),
        numeral({ titulo: "5. Soportes.", parrafos: ["La tabla T3 debe ajustarse con los valores que devuelva armarTabla."] }),
      ],
      notaParaLaEntidad: "[aqui va la nota que el modelo pidió]",
    });
    const errores = erroresDeForma(c).join("\n");
    expect(errores).toMatch(/Población en Apía.*referencia a una tabla por su ID/);
    expect(errores).toMatch(/tabla en markdown/);
    expect(errores).toMatch(/otro alfabeto \(理\)/);
    expect(errores).toMatch(/nombre de una herramienta \("armarTabla"\)/);
    expect(errores).toMatch(/La nota para la entidad tiene una instrucción/);
  });
});

describe("limpieza del documento", () => {
  it("cambia rayas por coma, quita repetidos y usa los municipios de la ficha", () => {
    const c = limpiarForma(
      certificado({
        membrete: "DEPARTAMENTO DE RISARALDA — DESPACHO DEL GOBERNADOR",
        introduccion: [PARRAFO, PARRAFO, `${PARRAFO} `],
        ficha: [
          { dato: "Modalidad", detalle: "Obras por Impuestos – Fiducia" },
          { dato: "Modalidad", detalle: "Obras por Impuestos – Fiducia" },
        ],
        numerales: [numeral({ titulo: "1. Ámbito.", parrafos: ["Perfiles de 20–40 Mbps."], tabla: { columnas: ["Municipio", "Sedes"], filas: [["APIA", "21"], ["BELEN DE UMBRIA", "33"]] } })],
      }),
      ["Apía", "Belén de Umbría"],
    );
    expect(c.membrete).toBe("DEPARTAMENTO DE RISARALDA, DESPACHO DEL GOBERNADOR");
    expect(c.introduccion).toEqual([PARRAFO]);
    expect(c.ficha).toEqual([{ dato: "Modalidad", detalle: "Obras por Impuestos, Fiducia" }]);
    expect(c.numerales[0].parrafos).toEqual(["Perfiles de 20-40 Mbps."]);
    expect(c.numerales[0].tabla?.filas.map((f) => f[0])).toEqual(["Apía", "Belén de Umbría"]);
  });
});

describe("cifras por municipio contra el anexo", () => {
  const sedes = {
    columnas: ["No.", "Municipio", "Institución educativa", "Sede", "Código DANE sede"],
    filas: [
      ["1", "Apía", "IE Santo Tomás", "Principal", "166045000023"],
      ["2", "Apía", "CE Jordania", "Alta Estrella", "266045000281"],
      ["3", "Balboa", "IE Balboa", "Principal", "166075000011"],
    ],
  };

  it("cuenta las sedes y saca el código DANE del municipio", () => {
    const m = municipiosDelAnexo(sedes);
    expect([...m.values()].map((v) => [v.nombre, v.filas, [...v.dane]])).toEqual([
      ["Apía", 2, ["66045"]],
      ["Balboa", 1, ["66075"]],
    ]);
  });

  it("encuentra un código DANE ajeno y una cantidad de sedes que no cuadra", () => {
    const c = certificado({
      numerales: [
        numeral({
          titulo: "1. Ámbito territorial.",
          parrafos: ["Los municipios del proyecto son los siguientes."],
          tabla: { columnas: ["Municipio", "Código DANE", "Sedes"], filas: [["APIA", "17050", "2"], ["Balboa", "66075", "9"], ["Total", "", "11"]] },
        }),
      ],
    });
    expect(cifrasPorMunicipio(c, municipiosDelAnexo(sedes))).toEqual([
      'La tabla de "1. Ámbito territorial." da a Apía el código DANE 17050 y el anexo indica 66045.',
      'La tabla de "1. Ámbito territorial." da a Balboa 9 sedes y el anexo tiene 1.',
    ]);
  });

  it("no revisa las tablas que armó el código", () => {
    const c = certificado({ numerales: [numeral({ titulo: "1.", tablaDeDatos: "T1", tabla: { columnas: ["Municipio", "Sedes"], filas: [["Apía", "9"]] } })] });
    expect(cifrasPorMunicipio(c, municipiosDelAnexo(sedes))).toEqual([]);
  });
});

describe("códigos DANE inventados", () => {
  const municipios = municipiosDelAnexo({ columnas: ["Municipio", "Código DANE sede"], filas: [["APIA", "166045000023"]] });
  const conCodigos = (...codigos: string[]) =>
    certificado({ numerales: [numeral({ titulo: "1. Existencia.", tabla: { columnas: ["Código DANE del establecimiento", "Sedes"], filas: codigos.map((d) => [d, "1"]) } })] });

  it("encuentra los de un municipio que no está en el proyecto", () => {
    expect(codigosAjenos(conCodigos("213001000000", "166045000686"), municipios)).toEqual([expect.stringContaining("1 códigos DANE que no son de los municipios del proyecto, p. ej. 213001000000")]);
  });

  it("acepta otro código del mismo municipio", () => {
    expect(codigosAjenos(conCodigos("166045000686"), municipios)).toEqual([]);
  });
});

it("numera los títulos solo si ninguno trae número, y quita las citas de markdown", () => {
  const titulos = (...t: string[]) => conNumeros(t.map((titulo) => numeral({ titulo }))).map((n) => n.titulo);
  expect(titulos("Servicios públicos", "Sostenibilidad")).toEqual(["1. Servicios públicos", "2. Sostenibilidad"]);
  expect(titulos("PRIMERO. Ámbito", "Soportes")).toEqual(["PRIMERO. Ámbito", "Soportes"]);
  expect(limpiarForma(certificado({ cierre: ["> Se expide en Pereira."] }), []).cierre).toEqual(["Se expide en Pereira."]);
});

it("encuentra una nota casi vacía o que es un informe", () => {
  expect(errorDeNota("[Título separado del cuerpo]")).toMatch(/tiene 28 caracteres/);
  expect(errorDeNota("x".repeat(2_000))).toMatch(/tiene 2000 caracteres/);
  expect(errorDeNota("x".repeat(900))).toBeNull();
});

it("encuentra en la nota un código DANE del municipio que el anexo no trae", () => {
  const con = (codigo: string) => codigosDesconocidos(certificado({ notaParaLaEntidad: `Cotejar SE VILLA CLARET ${codigo}.` }), new Set(["266572000109"]));
  expect(con("266572000386")).toEqual([expect.stringContaining("266572000386 en la nota para la entidad")]);
  expect(con("266572000109")).toEqual([]);
  expect(con("202600000123")).toEqual([]);
});

describe("secciones de cada lado de la firma", () => {
  const a = numeral({ titulo: "1. ELEMENTOS REQUERIDOS", parrafos: ["Equipos nuevos."] });
  const b = numeral({ titulo: "2. CONDICIONES GENERALES", parrafos: ["Vigencia de doce meses."] });
  const lados = (c: CertificadoRedactado) => [c.numerales, c.despuesDeFirma];

  it("en una cotización van después de la firma y una sola vez", () => {
    expect(lados(seccionesEnSuLugar(certificado({ numerales: [a, b], despuesDeFirma: [a, b] }), true))).toEqual([[], [a, b]]);
    expect(lados(seccionesEnSuLugar(certificado({ numerales: [a, b] }), true))).toEqual([[], [a, b]]);
    expect(lados(seccionesEnSuLugar(certificado({ numerales: [a], despuesDeFirma: [b] }), true))).toEqual([[], [a, b]]);
    expect(lados(seccionesEnSuLugar(certificado({ numerales: [{ ...b, parrafos: ["Otra redacción."] }], despuesDeFirma: [a, b] }), true))).toEqual([[], [a, b]]);
  });

  it("en un certificado quita lo que se repite después de la firma y conserva lo demás", () => {
    const anexos = numeral({ titulo: "Anexos", parrafos: ["El presupuesto."] });
    expect(lados(seccionesEnSuLugar(certificado({ numerales: [a, b], despuesDeFirma: [b, anexos] }), false))).toEqual([[a, b], [anexos]]);
  });
});
