import { describe, expect, it } from "vitest";
import { entidadesDe, municipiosDe, textoMunicipios } from "./divipola";

describe("entidadesDe", () => {
  it("sin ubicación no hay entidades", () => {
    expect(entidadesDe("", [])).toEqual([]);
    expect(entidadesDe("Risaraldá", [])).toEqual([]);
  });

  it("con solo departamento ofrece la gobernación", () => {
    expect(entidadesDe("Risaralda", [])).toEqual(["Gobernación de Risaralda"]);
  });

  it("con un municipio ofrece gobernación y alcaldía", () => {
    expect(entidadesDe("Risaralda", ["Pereira"])).toEqual(["Gobernación de Risaralda", "Alcaldía de Pereira"]);
  });

  it("con varios municipios solo ofrece la gobernación", () => {
    expect(entidadesDe("Risaralda", ["Apía", "Balboa"])).toEqual(["Gobernación de Risaralda"]);
  });

  it("ignora un municipio de otro departamento", () => {
    expect(entidadesDe("Caldas", ["Pereira"])).toEqual(["Gobernación de Caldas"]);
  });

  it("Bogotá solo tiene alcaldía mayor", () => {
    expect(entidadesDe("Bogotá, D.C.", ["Bogotá, D.C."])).toEqual(["Alcaldía Mayor de Bogotá, D.C."]);
  });
});

describe("textoMunicipios", () => {
  it("nombra un municipio, cuenta varios y reconoce todos", () => {
    expect(textoMunicipios("Risaralda", [])).toBeNull();
    expect(textoMunicipios("Risaralda", ["Apía"])).toBe("Apía");
    expect(textoMunicipios("Risaralda", ["Apía", "Balboa"])).toBe("2 municipios");
    expect(textoMunicipios("Risaralda", municipiosDe("Risaralda"))).toBe("Todos los municipios");
  });
});
