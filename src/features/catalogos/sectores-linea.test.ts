import { describe, expect, it } from "vitest";
import { esDeSectores, sectoresDeLinea } from "./sectores-linea";

const reconoce = (linea: Parameters<typeof sectoresDeLinea>[0], entidad: string) => sectoresDeLinea(linea).some((s) => s.patron.test(entidad));

describe("sectores de una línea", () => {
  it("los programas de las MGA aprobadas son de su línea", () => {
    expect(esDeSectores("4503004", sectoresDeLinea("cambio_climatico"))).toBe(true);
    expect(esDeSectores("2402125", sectoresDeLinea("cambio_climatico"))).toBe(false);
    expect(esDeSectores("2402006", sectoresDeLinea("transporte"))).toBe(true);
    expect(esDeSectores("4102005", sectoresDeLinea("educacion"))).toBe(true);
    expect(sectoresDeLinea(null)).toEqual([]);
  });

  it("reconoce la entidad nacional y no la confunde con una secretaría", () => {
    expect(reconoce("cambio_climatico", "unidad nacional para la gestion del riesgo de desastres")).toBe(true);
    expect(reconoce("cambio_climatico", "minambiente")).toBe(true);
    expect(reconoce("cambio_climatico", "alcaldia, secretaria de ambiente, mineria y agropecuario")).toBe(false);
    expect(reconoce("educacion", "ministerio educacion nacional - gestion general")).toBe(true);
    expect(reconoce("educacion", "icbf")).toBe(true);
    expect(reconoce("tic", "ministerio de tecnologias de la informacion")).toBe(true);
  });
});
