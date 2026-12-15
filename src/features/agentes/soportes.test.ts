import { describe, expect, it } from "vitest";
import { cotejarSoportes } from "./soportes";

const documento = "Acta de entrega.pdf";
const fragmento = "Se entregaron 45 equipos";
const lecturas = [{ documento, texto: "Se entregaron\n45 equipos el viernes.", paginas: "4 a 5" }];

describe("soportes de una corrección", () => {
  it.each(["cumple", "parcial", "no_aplica"] as const)("exige evidencia para %s", (veredicto) => {
    expect(cotejarSoportes(veredicto, [], lecturas)).toHaveProperty("error");
  });

  it("admite un incumplimiento por ausencia de soporte", () => {
    expect(cotejarSoportes("no_cumple", [], [])).toEqual({ documentos: [], referencias: [] });
  });

  it("rechaza documentos sin leer, nombres parciales, cifras alteradas y citas vacías", () => {
    expect(cotejarSoportes("cumple", [{ documento, fragmento }], [])).toHaveProperty("error");
    for (const cita of [{ documento: "Acta", fragmento }, { documento, fragmento: "Se entregaron 46 equipos" }, { documento, fragmento: "   " }]) {
      expect(cotejarSoportes("cumple", [{ documento, fragmento }, cita], lecturas)).toHaveProperty("error");
    }
  });

  it("acepta saltos de línea y conserva el rango leído", () => {
    expect(cotejarSoportes("cumple", [{ documento, fragmento }], lecturas)).toEqual({
      documentos: [documento],
      referencias: ["Acta de entrega.pdf (lectura de pág. 4 a 5), «Se entregaron 45 equipos»"],
    });
  });
});
