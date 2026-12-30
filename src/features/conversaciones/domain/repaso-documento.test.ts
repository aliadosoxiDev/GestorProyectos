import { describe, expect, it } from "vitest";
import { archivosNombrados, compararVersiones, mismoDocumento, tablasRepetidas, versionMasReciente, pasajesPorQuitar } from "./repaso-documento";

const datos = [
  ["Proyecto", "Reforzamiento del CDITI"],
  ["Predio", "Diagonal 27A"],
  ["Fuente de las áreas", "Areas CDTII.261210.xlsx, hoja bloques"],
  ["Fecha límite", "11 de enero de 2027"],
];
const generales = { encabezado: "1. Datos generales", tabla: { columnas: ["Dato", "Detalle"], filas: datos } };
const objeto = { encabezado: "2. Objeto", texto: "Los estudios." };
const id = (n: number) => `${String(n).repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;

describe("compararVersiones", () => {
  it("dice que se agregó la ficha y que la sección con los mismos datos sigue igual", () => {
    const antes = { secciones: [generales, objeto] };
    const despues = { ficha: datos.map(([dato, detalle]) => ({ dato, detalle })), secciones: [generales, { ...objeto, texto: "Otro." }] };
    expect(compararVersiones(antes, despues)).toEqual({
      cambios: ["se agregó la tabla ficha del inicio", "cambió la sección «2. Objeto»"],
      sinCambios: ["1. Datos generales"],
    });
  });

  it("reconoce una sección renumerada, una quitada y un documento que no cambió", () => {
    const antes = { secciones: [generales, objeto] };
    expect(compararVersiones(antes, { secciones: [{ ...objeto, encabezado: "1. Objeto" }] }).cambios).toEqual(["cambió la sección «1. Objeto»", "se quitó la sección «1. Datos generales»"]);
    expect(compararVersiones(antes, { secciones: [generales, { ...objeto, texto: "Los estudios.", tabla: undefined }] }).cambios).toEqual([]);
  });
});

describe("tablasRepetidas", () => {
  it("encuentra los datos generales puestos dos veces aunque una fila difiera", () => {
    const ficha = datos.map(([dato, detalle], i) => ({ dato, detalle: i === 2 ? "Excel anexo" : detalle }));
    expect(tablasRepetidas({ ficha, secciones: [generales] })).toEqual(["la tabla ficha del inicio", "la sección «1. Datos generales»"]);
  });

  it("no confunde dos tablas distintas", () => {
    expect(tablasRepetidas({ secciones: [generales, { encabezado: "Áreas", tabla: { columnas: ["Bloque", "Área"], filas: [["1", "20"], ["2", "30"], ["3", "40"]] } }] })).toBeNull();
  });
});

describe("archivosNombrados", () => {
  it("saca el nombre completo de una cita y no lo repite", () => {
    const cita = "Muros con grietas [02. GOR-F-012 Informe afectaciones sismo CDITI.260814.pdf, págs. 6 y 19].";
    expect(archivosNombrados([cita, cita, "Áreas CDTII.261210.xlsx, hoja bloques"])).toEqual(["02. GOR-F-012 Informe afectaciones sismo CDITI.260814.pdf", "CDTII.261210.xlsx"]);
  });

  it("deja pasar direcciones web, extensiones sueltas y textos corrientes", () => {
    expect(archivosNombrados(["Ver https://www.dnp.gov.co/guia.pdf", "En Excel (.xlsx) y en PDF firmado.", "NSR-10 A.9 y K.4", "9.194,71 m²"])).toEqual([]);
  });
});

describe("versionMasReciente", () => {
  const prepliego = `${id(1)}-prepliego-de-condiciones-para-cotizar-los-estudios-y-disenos-del-cditi-sena-dosq.docx`;
  const solicitud = `${id(2)}-solicitud-de-cotizacion-de-estudios-y-disenos-cditi-sena-dosquebradas.pdf`;
  const siguiente = `${id(3)}-prepliego-de-condiciones-para-cotizar-los-estudios-y-disenos-del-cditi-sena-dosq.docx`;

  it("avisa de la solicitud que se hizo después del prepliego, y ya no al seguir con el que vino luego", () => {
    const chat = [`Salió ${prepliego}`, `Salió ${solicitud} y ${solicitud.replace(".pdf", ".docx")}`];
    expect(versionMasReciente(prepliego, chat)).toBe(solicitud);
    expect(versionMasReciente(siguiente, [...chat, siguiente, `Otra vez ${solicitud}`])).toBeNull();
  });

  it("no avisa por el otro formato del mismo documento ni por uno que no salió en el chat", () => {
    expect(versionMasReciente(prepliego, [prepliego, prepliego.replace(".docx", ".pdf")])).toBeNull();
    expect(versionMasReciente(prepliego, [solicitud])).toBeNull();
  });

  it("no junta certificados de municipios distintos", () => {
    expect(mismoDocumento(`${id(1)}-certificado-del-alcalde-de-marsella.docx`, `${id(2)}-certificado-del-alcalde-de-mistrato.docx`)).toBe(false);
  });
});

describe("pasajesPorQuitar", () => {
  it("encuentra lo que ya no debe decir, sin importar tildes, mayúsculas, plurales ni saltos de línea", () => {
    const textos = ["Cubre 10 municipios.", "Son 12\nMunicipios no certificados.", "Los Contribuyentes están por definir.", "La interventoria de Apía revisa."];
    expect(pasajesPorQuitar(textos, ["12 municipios", "contribuyente", "interventoría"]).map((p) => p.termino)).toEqual(["12 municipios", "contribuyente", "interventoría"]);
    expect(pasajesPorQuitar(textos, ["interventoría"])[0].pasaje).toBe("La interventoria de Apía revisa.");
  });

  it("no confunde una cifra con parte de otra ni toma los signos como patrón", () => {
    expect(pasajesPorQuitar(["Hay 112 sedes, 15.191 y 1.700 equipos por $3 (tres)."], ["12 sedes", "15", "700", "1", "$", " "])).toEqual([]);
    expect(pasajesPorQuitar(["Cuesta $3 (tres)."], ["$3 (tres)"])).toHaveLength(1);
  });
});
