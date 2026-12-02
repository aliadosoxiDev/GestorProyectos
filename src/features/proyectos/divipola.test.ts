import { describe, expect, it } from "vitest";
import { entidadesDe } from "./divipola";

describe("entidadesDe", () => {
  it("sin ubicación no hay entidades", () => {
    expect(entidadesDe("", "")).toEqual([]);
    expect(entidadesDe("Risaraldá", null)).toEqual([]);
  });

  it("con solo departamento ofrece la gobernación", () => {
    expect(entidadesDe("Risaralda", "")).toEqual(["Gobernación de Risaralda"]);
  });

  it("con municipio ofrece gobernación y alcaldía", () => {
    expect(entidadesDe("Risaralda", "Pereira")).toEqual(["Gobernación de Risaralda", "Alcaldía de Pereira"]);
  });

  it("ignora un municipio de otro departamento", () => {
    expect(entidadesDe("Caldas", "Pereira")).toEqual(["Gobernación de Caldas"]);
  });

  it("Bogotá solo tiene alcaldía mayor", () => {
    expect(entidadesDe("Bogotá, D.C.", "Bogotá, D.C.")).toEqual(["Alcaldía Mayor de Bogotá, D.C."]);
  });
});
