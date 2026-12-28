import { describe, expect, it } from "vitest";
import { lineasIdentidad, textoCodigo } from "./identidad";

const BASE = {
  nombre: "Fortalecimiento del entorno digital",
  bpin: null,
  entidad: "Gobernación de Risaralda",
  contribuyente: null,
  departamento: "Risaralda",
  municipios: [] as string[],
};

describe("lineasIdentidad", () => {
  it("marca el nombre como tentativo mientras no hay BPIN", () => {
    const texto = lineasIdentidad(BASE).join("\n");
    expect(texto).toContain("nombre tentativo");
    expect(texto).toContain("Contribuyente que presenta con Aliados Oxi: aún no definido");
    expect(texto).toContain("Entidad territorial beneficiaria: Gobernación de Risaralda");
  });

  it("con BPIN da el código y no marca el nombre", () => {
    const texto = lineasIdentidad({ ...BASE, bpin: "2025000040013", contribuyente: "Empresa S.A." }).join("\n");
    expect(texto).toContain("Código BPIN: 2025000040013");
    expect(texto).not.toContain("tentativo");
    expect(texto).toContain("Empresa S.A.");
  });

  it("lista los municipios", () => {
    expect(lineasIdentidad({ ...BASE, municipios: ["Apía"] })).toContain("Municipio: Apía");
    expect(lineasIdentidad({ ...BASE, municipios: ["Apía", "Balboa"] })).toContain("Municipios (2): Apía, Balboa");
  });
});

describe("varios departamentos", () => {
  it("dice los municipios y la beneficiaria de cada uno", () => {
    const texto = lineasIdentidad({
      ...BASE,
      municipios: ["Mistrató"],
      otrosTerritorios: [{ departamento: "Caldas", municipios: ["Palestina"], entidad: null }],
    }).join("\n");
    expect(texto).toContain("Cubre 2 departamentos");
    expect(texto).toContain("- Risaralda. Municipios: Mistrató. Beneficiaria: Gobernación de Risaralda");
    expect(texto).toContain("- Caldas. Municipios: Palestina. Beneficiaria: aún no definida");
    expect(texto).not.toContain("Municipio: Mistrató");
  });
});

it("distingue el ID MGA del BPIN y con cualquiera de los dos el nombre deja de ser tentativo", () => {
  const conId = { ...BASE, idMga: "1897046" };
  expect(lineasIdentidad(conId).join("\n")).toContain("ID MGA: 1897046");
  expect(lineasIdentidad(conId).join("\n")).not.toMatch(/BPIN|tentativo/);
  expect(textoCodigo(conId)).toBe("ID MGA 1897046");
  expect(textoCodigo({ ...conId, bpin: "2025000040013" })).toBe("BPIN 2025000040013");
  expect(textoCodigo(BASE)).toBe("Sin código MGA");
});
