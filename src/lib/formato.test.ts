import { describe, expect, it } from "vitest";
import { formatoTamano } from "./formato";

describe("formatoTamano", () => {
  it("muestra KB redondeando hacia arriba hasta 1 MB", () => {
    expect(formatoTamano(1)).toBe("1 KB");
    expect(formatoTamano(1024 * 1024)).toBe("1024 KB");
  });

  it("muestra MB con un decimal por encima de 1 MB", () => {
    expect(formatoTamano(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
