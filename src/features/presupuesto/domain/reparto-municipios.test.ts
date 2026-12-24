import { expect, it } from "vitest";
import { repartirPorMunicipio } from "./reparto-municipios";

const texto = `## Hoja: Hoja1
MUNICIPIO | SEDE | MUEBLES
APIA | SE UNO | 1
BELEN DE UMBRIA | SE DOS | 2
APIA | SE TRES | 1
TOTAL |  | 4`;
const documentos = [{ nombre: "Sedes Muebles.xlsx", texto }, { nombre: "Escaneo.pdf", texto: null }];
const tabla = { documento: "Sedes Muebles.xlsx", columnaMunicipio: "Municipio", columnaCantidad: "Muebles" };

it("suma la columna por municipio, o cuenta filas si no hay columna", () => {
  expect(repartirPorMunicipio(documentos, tabla, 4)).toEqual([{ municipio: "APIA", cantidad: 2 }, { municipio: "BELEN DE UMBRIA", cantidad: 2 }]);
  expect(repartirPorMunicipio(documentos, { ...tabla, columnaCantidad: null }, 3)).toEqual([{ municipio: "APIA", cantidad: 2 }, { municipio: "BELEN DE UMBRIA", cantidad: 1 }]);
});

it("no reparte si la suma no da la cantidad o la tabla no existe", () => {
  expect(repartirPorMunicipio(documentos, tabla, 5)).toBeNull();
  expect(repartirPorMunicipio(documentos, { ...tabla, columnaMunicipio: "Vereda" }, 4)).toBeNull();
  expect(repartirPorMunicipio(documentos, { ...tabla, documento: "Otro.xlsx" }, 4)).toBeNull();
  expect(repartirPorMunicipio(documentos, { ...tabla, documento: "Escaneo.pdf" }, 4)).toBeNull();
  expect(repartirPorMunicipio(documentos, null, 4)).toBeNull();
});
