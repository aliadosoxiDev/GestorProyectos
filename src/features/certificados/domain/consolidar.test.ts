import { describe, expect, it } from "vitest";
import { sedesEtnicas } from "./consolidar";

const columnas = ["Municipio", "Código DANE institución", "Institución", "Sede", "Matrícula"];

describe("sedesEtnicas", () => {
  it("cuenta por municipio las sedes de instituciones indígenas o etnoeducativas", () => {
    const filas = [
      ["Pueblo Rico", "1", "INSTITUCIÓN EDUCATIVA INDÍGENA DACHI DRUA", "BICHUBARA", 40],
      ["Pueblo Rico", "1", "INSTITUCIÓN EDUCATIVA INDÍGENA DACHI DRUA", "MARRUECOS", 10],
      ["Marsella", "2", "IE ETNOEDUCATIVO AGRÍCOLA WAARRARA DEE", "ALTOMIRA", null],
      ["Apía", "3", "IE LA FLORESTA", "LA FLORESTA", 25],
    ];
    expect(sedesEtnicas({ columnas, filas })).toEqual([
      { municipio: "Pueblo Rico", sedes: 2, matricula: 50, instituciones: ["INSTITUCIÓN EDUCATIVA INDÍGENA DACHI DRUA"] },
      { municipio: "Marsella", sedes: 1, matricula: 0, instituciones: ["IE ETNOEDUCATIVO AGRÍCOLA WAARRARA DEE"] },
    ]);
  });

  it("sin columna de municipio no propone nada", () => {
    expect(sedesEtnicas({ columnas: ["Institución"], filas: [["IE INDÍGENA"]] })).toEqual([]);
  });
});
