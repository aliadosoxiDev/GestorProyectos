import { describe, expect, it } from "vitest";
import { escaparLatex } from "./latex";

describe("escaparLatex", () => {
  it("deja igual el texto sin caracteres especiales, con tildes y eñes", () => {
    expect(escaparLatex("Dotación pedagógica en Mistrató, año 2026")).toBe("Dotación pedagógica en Mistrató, año 2026");
  });

  it("escapa los caracteres reservados de LaTeX", () => {
    expect(escaparLatex("formulacion_rural@ejemplo.gov.co")).toBe("formulacion\\_rural@ejemplo.gov.co");
    expect(escaparLatex("Agua & saneamiento al 100% por $5.000 (#3)")).toBe(
      "Agua \\& saneamiento al 100\\% por \\$5.000 (\\#3)",
    );
    expect(escaparLatex("{a} ~ b^2")).toBe("\\{a\\} \\textasciitilde{} b\\textasciicircum{}2");
  });

  it("escapa la barra invertida sin tocar las secuencias que agrega", () => {
    expect(escaparLatex("\\input{/etc/passwd}")).toBe("\\textbackslash{}input\\{/etc/passwd\\}");
  });

  it("protege los corchetes para que no abran un argumento opcional", () => {
    expect(escaparLatex("[Por definir]")).toBe("{[}Por definir{]}");
  });

  it("junta espacios y saltos de línea y quita los caracteres de control", () => {
    expect(escaparLatex("  Primera línea\r\n\r\nSegunda\tlínea\u0007  ")).toBe("Primera línea Segunda línea");
  });
});
