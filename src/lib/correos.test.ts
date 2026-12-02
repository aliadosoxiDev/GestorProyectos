import { describe, expect, it } from "vitest";
import { correoPermitido } from "./correos";

const config = { correos: ["ana@gmail.com"], dominios: ["aliadosoxi.com"], produccion: true };

describe("correoPermitido", () => {
  it("acepta correos y dominios de la lista sin importar mayúsculas", () => {
    expect(correoPermitido("Ana@Gmail.com", config)).toBe(true);
    expect(correoPermitido("pedro@ALIADOSOXI.com", config)).toBe(true);
  });

  it("rechaza lo que no está en la lista", () => {
    expect(correoPermitido("otro@gmail.com", config)).toBe(false);
    expect(correoPermitido("x@aliadosoxi.com.co", config)).toBe(false);
  });

  it("rechaza correos vacíos", () => {
    expect(correoPermitido(null, config)).toBe(false);
    expect(correoPermitido("", config)).toBe(false);
  });

  it("sin lista solo permite fuera de producción", () => {
    const vacia = { correos: [], dominios: [] };
    expect(correoPermitido("a@b.com", { ...vacia, produccion: false })).toBe(true);
    expect(correoPermitido("a@b.com", { ...vacia, produccion: true })).toBe(false);
  });
});
