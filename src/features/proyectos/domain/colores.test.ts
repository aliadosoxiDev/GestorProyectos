import { describe, expect, it } from "vitest";
import { COLORES, colorDe } from "./colores";

describe("colorDe", () => {
  it("respeta el color elegido", () => {
    expect(colorDe({ id: crypto.randomUUID(), color: "rosa" })).toBe("rosa");
  });

  it("sin color elegido deriva siempre el mismo del id", () => {
    const id = crypto.randomUUID();
    expect(colorDe({ id, color: null })).toBe(colorDe({ id, color: null }));
    expect(COLORES).toContain(colorDe({ id, color: null }));
  });

  it("reparte los proyectos entre varios colores", () => {
    const usados = new Set(Array.from({ length: 60 }, () => colorDe({ id: crypto.randomUUID(), color: null })));
    expect(usados.size).toBeGreaterThan(4);
    // Se confunden con un error y con un pendiente.
    expect(usados).not.toContain("coral");
    expect(usados).not.toContain("ambar");
  });
});
