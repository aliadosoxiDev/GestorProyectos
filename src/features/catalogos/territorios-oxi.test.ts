import { describe, expect, it } from "vitest";
import { municipiosDe } from "./divipola";
import {
  focalizacion,
  MUNICIPIOS_PDET,
  MUNICIPIOS_ZOMAC,
  SUBREGIONES_PDET,
  textoFocalizacion,
  textoTablaTerritorios,
} from "./territorios-oxi";

describe("tablas ZOMAC y PDET", () => {
  it("tienen los 344 municipios ZOMAC y los 170 PDET", () => {
    expect(Object.values(MUNICIPIOS_ZOMAC).flat()).toHaveLength(344);
    expect(Object.values(MUNICIPIOS_PDET).flatMap(Object.keys)).toHaveLength(170);
    expect(SUBREGIONES_PDET).toHaveLength(16);
  });

  it("todos los nombres existen en la DIVIPOLA", () => {
    for (const [departamento, municipios] of Object.entries(MUNICIPIOS_ZOMAC)) {
      for (const m of municipios) expect(municipiosDe(departamento), `${m}, ${departamento}`).toContain(m);
    }
    for (const [departamento, municipios] of Object.entries(MUNICIPIOS_PDET)) {
      for (const m of Object.keys(municipios)) expect(municipiosDe(departamento), `${m}, ${departamento}`).toContain(m);
    }
  });

  it("solo Santa Marta, Valledupar y Ciénaga son PDET sin ser ZOMAC, como dice el Manual Operativo", () => {
    const pdetNoZomac = Object.entries(MUNICIPIOS_PDET).flatMap(([departamento, municipios]) =>
      Object.keys(municipios).filter((m) => !MUNICIPIOS_ZOMAC[departamento]?.includes(m)),
    );
    expect(pdetNoZomac.sort()).toEqual(["Ciénaga", "Santa Marta", "Valledupar"]);
  });
});

describe("focalizacion", () => {
  it("Pereira no es ZOMAC ni PDET", () => {
    expect(focalizacion("Risaralda", "Pereira")).toEqual({ zomac: false, pdet: null });
  });

  it("Pueblo Rico es ZOMAC y no PDET", () => {
    expect(focalizacion("Risaralda", "Pueblo Rico")).toEqual({ zomac: true, pdet: null });
  });

  it("Tumaco es ZOMAC y PDET con su subregión", () => {
    expect(focalizacion("Nariño", "San Andrés de Tumaco")).toEqual({
      zomac: true,
      pdet: "Pacífico y Frontera Nariñense",
    });
  });

  it("un municipio de otro departamento no se clasifica", () => {
    expect(focalizacion("Caldas", "Pereira")).toBeNull();
  });
});

describe("textos", () => {
  it("lee cada combinación", () => {
    expect(textoFocalizacion({ zomac: false, pdet: null })).toBe("no es ZOMAC ni PDET");
    expect(textoFocalizacion({ zomac: true, pdet: null })).toBe("ZOMAC, no PDET");
    expect(textoFocalizacion({ zomac: false, pdet: "Sierra Nevada Perijá" })).toBe(
      "PDET (subregión Sierra Nevada Perijá), no ZOMAC",
    );
  });

  it("la tabla nombra los departamentos sin municipios focalizados", () => {
    const tabla = textoTablaTerritorios();
    expect(tabla).toContain("- Risaralda. ZOMAC: Balboa, Mistrató, Pueblo Rico, Quinchía. PDET: ninguno.");
    expect(tabla).toContain("- Atlántico. ZOMAC: ninguno. PDET: ninguno.");
  });
});
