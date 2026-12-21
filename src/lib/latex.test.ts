import { describe, expect, it } from "vitest";
import { escaparLatex, escaparLatexParrafos } from "./latex";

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

  it("rompe ligaduras de guiones repetidos para que XeLaTeX no dibuje rayas", () => {
    expect(escaparLatex("OXI-R -- prueba --- fin")).toBe("OXI-R -{}- prueba -{}-{}- fin");
  });
});

describe("escaparLatexParrafos", () => {
  it("conserva la separación por líneas en blanco y escapa cada párrafo", () => {
    const entrada = "  Primer párrafo con 100% y\nsalto interno.\r\n \r\n\r\nSegundo párrafo con $5.000 & #2.\n\n  ";
    expect(escaparLatexParrafos(entrada)).toBe(
      "Primer párrafo con 100\\% y salto interno.\n\nSegundo párrafo con \\$5.000 \\& \\#2.",
    );
  });

  it("devuelve cadena vacía si solo hay espacios y caracteres de control", () => {
    expect(escaparLatexParrafos(" \n\n\t\u0000 \r\n ")).toBe("");
  });
});
