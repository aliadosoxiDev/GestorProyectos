import { describe, expect, it } from "vitest";
import { esTema, resolverTema, SCRIPT_TEMA } from "./tema";

describe("tema", () => {
  it("reconoce solo los temas válidos", () => {
    expect(esTema("claro")).toBe(true);
    expect(esTema("oscuro")).toBe(true);
    expect(esTema("sistema")).toBe(true);
    expect(esTema("auto")).toBe(false);
    expect(esTema(null)).toBe(false);
  });

  it("resuelve el tema según la preferencia o el sistema", () => {
    expect(resolverTema("claro", true)).toBe("claro");
    expect(resolverTema("oscuro", false)).toBe("oscuro");
    expect(resolverTema("sistema", true)).toBe("oscuro");
    expect(resolverTema("sistema", false)).toBe("claro");
  });

  it("el script inicial no contiene caracteres prohibidos", () => {
    expect(SCRIPT_TEMA).not.toMatch(/[—–;·]/);
  });
});
