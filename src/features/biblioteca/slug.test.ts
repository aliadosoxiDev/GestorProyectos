import { describe, expect, it } from "vitest";
import { slugDe, slugLibre } from "./slug";

describe("slug de un archivo subido", () => {
  it("quita tildes, signos y espacios", () => {
    expect(slugDe("Concepto tributario: autorretención en OXI-R")).toBe("concepto-tributario-autorretencion-en-oxi-r");
    expect(slugDe("  Año 2026 / Ñandú  ")).toBe("ano-2026-nandu");
  });

  it("no queda vacío ni termina en guion al recortar", () => {
    expect(slugDe("¿?")).toBe("documento");
    const largo = slugDe(`${"palabra ".repeat(7)}final`);
    expect(largo.length).toBeLessThanOrEqual(60);
    expect(largo.endsWith("-")).toBe(false);
  });

  it("agrega un número si ya está en uso", () => {
    expect(slugLibre("concepto", [])).toBe("concepto");
    expect(slugLibre("concepto", ["concepto", "concepto-2"])).toBe("concepto-3");
  });
});
