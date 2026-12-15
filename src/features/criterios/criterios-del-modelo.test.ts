import { describe, expect, it } from "vitest";
import { criteriosDelModelo } from "./criterios-del-modelo";
import { MAX_CARACTERES_CRITERIOS } from "./schemas";

describe("criteriosDelModelo", () => {
  it("quita rayas, punto y coma e interpuntos sin tocar las viñetas", () => {
    const texto = "## Presupuesto\n\n- Interventoría — entre 6 % y 8 %; sobre costo directo · siempre\n- AIU";
    expect(criteriosDelModelo(texto)).toBe("## Presupuesto\n\n- Interventoría, entre 6 % y 8 %. sobre costo directo. siempre\n- AIU");
  });

  it("junta los saltos de línea de sobra y respeta el tope", () => {
    expect(criteriosDelModelo("a\r\n\r\n\r\n\r\nb")).toBe("a\n\nb");
    expect(criteriosDelModelo("x".repeat(MAX_CARACTERES_CRITERIOS + 50))).toHaveLength(MAX_CARACTERES_CRITERIOS);
  });
});
