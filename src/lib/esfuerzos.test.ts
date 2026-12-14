import { describe, expect, it } from "vitest";
import { esfuerzoElegido, esfuerzoMinimo, esfuerzoPorDefecto } from "./esfuerzos";

describe("esfuerzoPorDefecto", () => {
  it("prefiere medio y si no lo hay toma el primero", () => {
    expect(esfuerzoPorDefecto(["low", "medium", "high"])).toBe("medium");
    expect(esfuerzoPorDefecto(["high", "max"])).toBe("high");
    expect(esfuerzoPorDefecto([])).toBe("medium");
  });
});

describe("esfuerzoElegido", () => {
  const deepseek = ["low", "medium", "high"] as const;

  it("respeta el pedido si el modelo lo distingue", () => {
    expect(esfuerzoElegido(deepseek, "high", "low")).toBe("high");
  });

  it("cae al preferido del agente si el pedido no se distingue", () => {
    expect(esfuerzoElegido(deepseek, "max", "low")).toBe("low");
    expect(esfuerzoElegido(deepseek, undefined, "high")).toBe("high");
  });

  it("cae al nivel por defecto del modelo si ninguno se distingue", () => {
    expect(esfuerzoElegido(deepseek, "max", "xhigh")).toBe("medium");
    expect(esfuerzoElegido(["high", "max"], undefined)).toBe("high");
  });
});

describe("esfuerzoMinimo", () => {
  it("da el nivel más bajo del modelo, o el respaldo", () => {
    expect(esfuerzoMinimo(["max", "high"], "high")).toBe("high");
    expect(esfuerzoMinimo(["medium", "low"], "medium")).toBe("low");
    expect(esfuerzoMinimo([], "medium")).toBe("medium");
  });
});
