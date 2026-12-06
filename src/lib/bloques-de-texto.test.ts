import { describe, expect, it } from "vitest";
import { bloquesDeTexto } from "./bloques-de-texto";

describe("bloquesDeTexto", () => {
  it("separa títulos, páginas, párrafos y filas, y quita las celdas vacías", () => {
    const bloques = bloquesDeTexto(
      [
        "## Hoja: Lista",
        "[■ = celda vacía con color de relleno.]",
        " | 2a. Justificación | ■ |  | MGA | ■ ■",
        "[Página 3]",
        "Primera línea",
        "segunda línea",
        "",
        "Otro párrafo",
      ].join("\n"),
    );
    expect(bloques).toEqual([
      { tipo: "titulo", texto: "Lista" },
      { tipo: "fila", celdas: ["2a. Justificación", "MGA"], numeral: "2a" },
      { tipo: "pagina", texto: "Página 3" },
      { tipo: "parrafo", texto: "Primera línea\nsegunda línea" },
      { tipo: "parrafo", texto: "Otro párrafo" },
    ]);
  });
});
