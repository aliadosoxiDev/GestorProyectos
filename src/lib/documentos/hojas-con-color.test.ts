import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { hojasConColor } from "./hojas-con-color";

it("lee el texto y el color de cada celda", () => {
  const [hoja] = hojasConColor(readFileSync(path.resolve("test/archivos/cronograma.xlsx")));
  expect(hoja.nombre).toBe("Cronograma");
  expect(hoja.filas[1]).toEqual([
    { texto: "1.1", color: null },
    { texto: "Contrato fiducia", color: null },
    { texto: "", color: "44546A" },
    { texto: "", color: "44546A" },
    { texto: "", color: null },
  ]);
});
