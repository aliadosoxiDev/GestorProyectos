import { describe, expect, it } from "vitest";
import { decodificarTexto } from "./texto";

describe("decodificarTexto", () => {
  it("decodifica UTF-8 estándar con tildes y eñes", () => {
    const bytes = new TextEncoder().encode("Dotación pedagógica, año 2026");
    expect(decodificarTexto(bytes)).toBe("Dotación pedagógica, año 2026");
  });

  it("usa Windows-1252 como respaldo cuando el archivo no es UTF-8 válido", () => {
    // "Año 2026: dotación €" en Windows-1252 (0xF1 = ñ, 0xF3 = ó, 0x80 = €)
    const bytes = new Uint8Array([
      0x41, 0xf1, 0x6f, 0x20, 0x32, 0x30, 0x32, 0x36, 0x3a, 0x20, 0x64, 0x6f, 0x74, 0x61, 0x63, 0x69, 0xf3, 0x6e, 0x20,
      0x80,
    ]);
    expect(decodificarTexto(bytes)).toBe("Año 2026: dotación €");
  });
});
