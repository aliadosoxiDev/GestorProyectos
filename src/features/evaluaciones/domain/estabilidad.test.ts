import { describe, expect, it } from "vitest";
import { medirEstabilidad } from "./estabilidad";

describe("medirEstabilidad", () => {
  it("marca los requisitos que cambian y mide el porcentaje de cada evaluación", () => {
    const reporte = medirEstabilidad([
      {
        resultados: [
          { codigo: "R1", veredicto: "cumple" },
          { codigo: "R2", veredicto: "cumple" },
        ],
        riesgos: [{ codigo: "R2" }, { codigo: "R2" }],
      },
      {
        resultados: [
          { codigo: "R1", veredicto: "cumple" },
          { codigo: "R2", veredicto: "parcial" },
        ],
        riesgos: [{ codigo: "R2" }, { codigo: null }],
      },
    ]);
    expect(reporte.requisitos).toEqual([
      { codigo: "R1", veredictos: ["cumple", "cumple"], estable: true },
      { codigo: "R2", veredictos: ["cumple", "parcial"], estable: false },
    ]);
    expect(reporte.acuerdo).toBe(0.5);
    expect(reporte.porcentajes).toEqual([100, 50]);
    expect(reporte.riesgos).toEqual([
      { codigo: "R2", evaluaciones: 2 },
      { codigo: null, evaluaciones: 1 },
    ]);
  });

  it("un requisito que falta en una evaluación no es estable", () => {
    const reporte = medirEstabilidad([
      { resultados: [{ codigo: "R1", veredicto: "cumple" }], riesgos: [] },
      { resultados: [], riesgos: [] },
    ]);
    expect(reporte.requisitos[0]).toEqual({ codigo: "R1", veredictos: ["cumple", null], estable: false });
  });
});
