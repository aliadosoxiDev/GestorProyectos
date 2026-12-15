import { describe, expect, it } from "vitest";
import { recortarHtml } from "./recortar-html";

describe("recortarHtml", () => {
  it("deja intacto el HTML que cabe en el límite", () => {
    expect(recortarHtml("<p>corto</p>", 100)).toBe("<p>corto</p>");
  });

  it("corta al último cierre de párrafo antes del límite", () => {
    const html = "<p>uno</p><p>dos</p><p>tres tres tres</p>";
    expect(recortarHtml(html, 25)).toBe("<p>uno</p><p>dos</p>");
  });

  it("corta en seco si no hay ningún párrafo cerrado antes del límite", () => {
    expect(recortarHtml("<table><tr><td>celda larga</td></tr></table>", 12)).toBe("<table><tr><");
  });
});
