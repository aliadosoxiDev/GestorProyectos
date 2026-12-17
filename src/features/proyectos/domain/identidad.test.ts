import { describe, expect, it } from "vitest";
import { lineasIdentidad } from "./identidad";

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
