import { describe, expect, it } from "vitest";
import { htmlATexto } from "./texto-office";

describe("htmlATexto", () => {
  it("conserva títulos, listas y tablas", () => {
    const html =
      "<h1>Documento técnico</h1><p>Diagnóstico &amp; situación <strong>actual</strong></p>" +
      "<ul><li>Uno</li><li>Dos</li></ul>" +
      "<table><tr><td><p>Producto</p></td><td><p>Meta</p></td></tr><tr><td>Aulas</td><td>4</td></tr></table>" +
      "<h2>Objetivos</h2>";
    expect(htmlATexto(html)).toBe(
      "# Documento técnico\nDiagnóstico & situación actual\n\n- Uno\n- Dos\n\n| Producto | Meta |\n| Aulas | 4 |\n\n## Objetivos",
    );
  });
});
