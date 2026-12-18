import { describe, expect, it } from "vitest";
import { certificadoSinCuerpo } from "./redactado";

const numeral = (parrafos: string[], filas = 0) => ({ titulo: "PRIMERO", parrafos, tabla: filas ? { columnas: ["A"], filas: Array.from({ length: filas }, () => ["x"]) } : null, notas: [], vinetas: [] });

describe("certificadoSinCuerpo", () => {
  it("rechaza numerales vacíos o de una palabra y acepta texto o tabla", () => {
    expect(certificadoSinCuerpo({ numerales: [] })).toBe(true);
    expect(certificadoSinCuerpo({ numerales: [numeral(["", "Ver anexo."])] })).toBe(true);
    expect(certificadoSinCuerpo({ numerales: [numeral([], 2)] })).toBe(false);
    expect(certificadoSinCuerpo({ numerales: [numeral(["Que los precios del proyecto corresponden a los de la región."])] })).toBe(false);
  });
});
