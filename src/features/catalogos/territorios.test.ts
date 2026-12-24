import { describe, expect, it } from "vitest";
import { municipiosDelProyecto, territoriosDe, textoCobertura, textoEntidades } from "./territorios";

const uno = { departamento: "Risaralda", municipios: ["Mistrató"], entidad: "Alcaldía de Mistrató" };
const varios = {
  ...uno,
  otrosTerritorios: [
    { departamento: "Caldas", municipios: ["Palestina"], entidad: "Institución Educativa Monseñor Alfonso de los Ríos" },
    { departamento: "Quindío", municipios: [], entidad: null },
  ],
};

describe("territorios del proyecto", () => {
  it("con un departamento se lee como siempre", () => {
    expect(textoCobertura(uno)).toBe("Mistrató, Risaralda");
    expect(textoEntidades(uno)).toBe("Alcaldía de Mistrató");
    expect(territoriosDe({ departamento: null, municipios: [] })).toEqual([]);
  });

  it("con varios dice el departamento de cada municipio y de cada entidad", () => {
    expect(textoCobertura(varios)).toBe("Mistrató (Risaralda), Palestina (Caldas), Quindío");
    expect(textoEntidades(varios)).toBe("Alcaldía de Mistrató (Risaralda), Institución Educativa Monseñor Alfonso de los Ríos (Caldas)");
    expect(territoriosDe(varios).map((t) => t.departamento)).toEqual(["Risaralda", "Caldas", "Quindío"]);
    expect(municipiosDelProyecto(varios)).toEqual(["Mistrató", "Palestina"]);
  });
});
