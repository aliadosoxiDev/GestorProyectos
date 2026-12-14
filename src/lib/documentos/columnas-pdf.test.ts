import { expect, it } from "vitest";
import { lineasConColumnas } from "./columnas-pdf";

const trozo = (str: string, x: number, y: number, width = 30) => ({
  str, transform: [10, 0, 0, 10, x, y], width, height: 10,
});

it("ordena por posición y separa cantidad y precio aun con un hueco pequeño", () => {
  expect(lineasConColumnas([
    trozo("70.319,00", 34, 21), trozo("Precio", 50, 40),
    trozo("480,00", 0, 20), trozo("Cantidad", 0, 40),
  ])).toEqual(["Cantidad | Precio", "480,00 | 70.319,00"]);
});

it("evita convertir párrafos justificados en tablas y une palabras partidas", () => {
  expect(lineasConColumnas([
    trozo("Educa", 0, 10), trozo("ción", 30, 10), trozo("rural", 80, 10),
  ])).toEqual(["Educación rural"]);
});
