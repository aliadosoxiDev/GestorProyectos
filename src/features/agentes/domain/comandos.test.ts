import { describe, expect, it } from "vitest";
import { COMANDOS_CHAT } from "./comandos";

describe("comandos del chat", () => {
  it("cada uno tiene un nombre propio de una sola palabra, que es lo que se puede escribir después de la barra", () => {
    const nombres = COMANDOS_CHAT.map((c) => c.name);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const nombre of nombres) expect(nombre).toMatch(/^\/[\p{L}]+$/u);
  });

  it("el texto queda listo para seguir escribiendo", () => {
    for (const { text } of COMANDOS_CHAT) expect(text).toMatch(/[\s?]$/);
  });
});
