import { describe, expect, it } from "vitest";
import { lecturas, lecturasDeDocumento } from "./lectura-numeros";

const iguales = (cifra: string, enDocumento: string) => lecturas(cifra).some((l) => lecturasDeDocumento(enDocumento).includes(l));

describe("lecturas de un número", () => {
  it.each([
    ["58.000", "58 000"],
    ["58.000", "58000"],
    ["1.155", "1,155"],
    ["$1.684.550,89".slice(1), "1,684,550.89"],
    ["1'684.550", "1684550"],
    ["1.684.550", "1,684,550.00"],
    ["6,1", "6.10"],
    ["6,1", "0.061"],
    ["7,0", "7.0"],
    ["05548", "5548"],
    ["10.08.2026", "10.08.2026"],
  ])("%s es lo mismo que %s", (cifra, documento) => expect(iguales(cifra, documento)).toBe(true));

  it.each([
    ["6,1", "61"],
    ["6,0", "60"],
    ["7,0", "7"],
    ["6,1", "6.100"],
    ["14.995", "149.95"],
  ])("%s no es %s", (cifra, documento) => expect(iguales(cifra, documento)).toBe(false));
});
