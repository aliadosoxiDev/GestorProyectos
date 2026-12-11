import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { normalizarPerfil, pareceMarcador, revisarForma } from "./forma";

describe("pareceMarcador", () => {
  it.each(["", "  ", "problema_central", "null", "N/A", "objetivo.general"])("«%s» es un marcador", (texto) => {
    expect(pareceMarcador(texto)).toBe(true);
  });

  it.each(["Pereira", "Daño estructural de las sedes", "0 a 10"])("«%s» no lo es", (texto) => {
    expect(pareceMarcador(texto)).toBe(false);
  });
});

describe("revisarForma", () => {
  it("no dice nada de un perfil bien llenado", () => {
    expect(revisarForma(perfilBase)).toEqual([]);
  });

  it("marca con severidad alta un problema que es el nombre del campo", () => {
    const observaciones = revisarForma({ ...perfilBase, problema: "problema_central" });
    expect(observaciones).toHaveLength(1);
    expect(observaciones[0]).toMatchObject({ aspecto: "problema", severidad: "alta" });
    expect(observaciones[0].detalle).toContain("problema_central");
  });

  it("marca listas vacías o con elementos sin contenido", () => {
    const observaciones = revisarForma({ ...perfilBase, causas: [], efectos: ["null", "Hacinamiento"] });
    expect(observaciones.map((o) => o.detalle)).toEqual([
      "La lista de causas está vacía.",
      "La lista de efectos tiene elementos sin contenido real.",
    ]);
  });
});

describe("normalizarPerfil", () => {
  it.each(["null", "$0", "0", "COP 0"])("deja sin costo un rango «%s»", (rango) => {
    expect(normalizarPerfil({ ...perfilBase, costoEstimado: { rango, base: "No hay base" } }).costoEstimado).toBeNull();
  });

  it("convierte los nulos escritos como texto y conserva lo demás", () => {
    const perfil = normalizarPerfil({ ...perfilBase, vinculoEmergencia: "null", poblacion: { ...perfilBase.poblacion, fuente: "null" } });
    expect(perfil.vinculoEmergencia).toBeNull();
    expect(perfil.poblacion.fuente).toBeNull();
    expect(perfil.fuentes[0]).toMatchObject({ url: "https://ungrd.gov.co", documento: null });
    expect(perfil.costoEstimado).toEqual(perfilBase.costoEstimado);
  });
});
