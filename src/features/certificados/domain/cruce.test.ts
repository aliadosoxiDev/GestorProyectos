import { describe, expect, it } from "vitest";
import type { CertificadoRedactado } from "@/db/schema";
import { cruzarConAnexo, filasDelAnexo, type DocumentoCruce } from "./cruce";

const anexo = {
  columnas: ["Municipio", "Sede", "Zona"],
  filas: [
    ["Apía", "A", "Urbana"],
    ["APIA", "B", "Rural"],
    ["Pueblo Rico", "C", "Rural"],
  ],
};

const doc = (d: Partial<DocumentoCruce> & { ficha?: CertificadoRedactado["ficha"] }): DocumentoCruce => ({
  nombre: d.nombre ?? "Documento",
  tipo: d.tipo ?? "afectacion",
  alcance: d.alcance ?? "proyecto",
  ambito: d.ambito ?? "",
  contenido: { ficha: d.ficha ?? [] } as unknown as CertificadoRedactado,
});

describe("filasDelAnexo", () => {
  it("salta el título y la fila vacía hasta el encabezado", () => {
    const hojas = [{ nombre: "Anexo", filas: [["Anexo A. Relación de sedes"], [], ["Municipio", "Sede"], ["Apía", "A"], [null, null]] }];
    expect(filasDelAnexo(hojas)).toEqual({ columnas: ["Municipio", "Sede"], filas: [["Apía", "A"]] });
    expect(filasDelAnexo([])).toBeNull();
  });
});

describe("cruzarConAnexo", () => {
  it("sin diferencias cuando las fichas cuadran con el anexo", () => {
    const docs = [
      doc({ nombre: "Afectación", ficha: [{ dato: "Localización", detalle: "3 sedes educativas oficiales" }] }),
      doc({ nombre: "Alcalde de Apía", tipo: "alcalde", alcance: "municipio", ambito: "Apía", ficha: [{ dato: "Localización en el municipio", detalle: "2 sedes de Apía" }] }),
      doc({ nombre: "Alcalde de Pueblo Rico", tipo: "alcalde", alcance: "municipio", ambito: "Pueblo Rico" }),
    ];
    expect(cruzarConAnexo(anexo, docs)).toEqual([]);
  });

  it("avisa del municipio sin alcalde, del documento sin filas y de la cifra que no cuadra", () => {
    const docs = [
      doc({ nombre: "Afectación", ficha: [{ dato: "Localización", detalle: "1.306 sedes de 12 municipios" }] }),
      doc({ nombre: "Alcalde de Apía", tipo: "alcalde", alcance: "municipio", ambito: "Apía", ficha: [{ dato: "Localización", detalle: "4 sedes" }] }),
      doc({ nombre: "Plan de vida de Balboa", tipo: "etnico", alcance: "municipio", ambito: "Balboa" }),
    ];
    expect(cruzarConAnexo(anexo, docs)).toEqual([
      "El anexo tiene 1 fila de Pueblo Rico y el paquete no tiene certificado del alcalde de Pueblo Rico.",
      "Plan de vida de Balboa es de Balboa, pero el anexo no tiene filas de ese municipio.",
      "Afectación dice 1.306 sedes en la ficha y el anexo tiene 3 filas.",
      "Alcalde de Apía dice 4 sedes en la ficha y el anexo tiene 2 filas de Apía.",
    ]);
  });

  it("no exige alcaldes si el paquete no los tiene, ni revisa cotizaciones ni campos entre corchetes", () => {
    const docs = [
      doc({ nombre: "Cotización", tipo: "cotizacion", alcance: "grupo", ambito: "Equipos", ficha: [{ dato: "Sedes", detalle: "99 sedes" }] }),
      doc({ nombre: "Único", ficha: [{ dato: "Localización", detalle: "[número] sedes" }] }),
    ];
    expect(cruzarConAnexo(anexo, docs)).toEqual([]);
  });
});

it("en un departamento detecta la omisión del grupo entero de alcaldes", () => {
  expect(cruzarConAnexo(anexo, [], true)).toHaveLength(2);
});

it("rechaza tablas municipales ausentes, repetidas o con otra sede aunque coincida el total", () => {
  const matriz = { columnas: ["Municipio", "Código DANE sede"], filas: [["Apía", "166045000023"], ["Apía", "166045000287"]] };
  const alcalde = doc({ tipo: "alcalde", alcance: "municipio", ambito: "Apía" });
  expect(cruzarConAnexo(matriz, [alcalde])).toHaveLength(1);
  for (const segundo of ["166045000023", "166045000099", "166045000287"]) {
    alcalde.contenido.numerales = [{ titulo: "", parrafos: [], notas: [], vinetas: [],
      tabla: { columnas: ["Código DANE de la sede"], filas: [["166045000023"], [segundo]] } }];
    expect(cruzarConAnexo(matriz, [alcalde])).toHaveLength(segundo === "166045000287" ? 0 : 1);
  }
});
