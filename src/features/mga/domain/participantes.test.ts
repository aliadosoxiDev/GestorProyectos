import { describe, expect, it } from "vitest";
import { contribucionDe, PAPELES } from "./participantes";

describe("contribucionDe", () => {
  it("pone el papel de la ART y del DNP aunque Hugo no lo diga", () => {
    expect(contribucionDe(null, "", "Agencia de Renovación del Territorio (ART)")).toBe(PAPELES.art);
    expect(contribucionDe(undefined, "", "Departamento Nacional de Planeación")).toBe(PAPELES.dnp);
  });

  it("sin papel y con otra entidad deja lo que venía", () => {
    expect(contribucionDe(null, "Aporta el lote.", "Departamento del Quindío")).toBe("Aporta el lote.");
  });
});
