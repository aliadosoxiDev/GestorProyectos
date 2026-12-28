import { expect, it } from "vitest";
import { textosMontados } from "./solapes-pdf";

const caja = (texto: string, x: number, y: number, ancho: number, alto = 10) => ({ texto, x, y, ancho, alto });

it("encuentra un rótulo encima de otro texto", () => {
  expect(textosMontados([caja("ALIADOS OXI", 100, 500, 60), caja("coordina", 110, 502, 30, 7)])).toEqual([["ALIADOS OXI", "coordina"]]);
});

it("no confunde palabras seguidas, renglones apretados, exponentes ni espacios", () => {
  expect(
    textosMontados([caja("Hola", 0, 100, 20), caja("mundo", 19, 100, 30), caja("otro renglón", 0, 91, 50), caja("2", 49, 104, 4, 6), caja(" ", 0, 100, 40)]),
  ).toEqual([]);
});
