import { describe, expect, it } from "vitest";
import datos from "../../../contenido/municipios-oxi-r.json";
import { municipiosDe } from "./divipola";
import { senalOxiR, textoSenalOxiR } from "./municipios-oxi-r";

describe("municipios de OXI-R", () => {
  const todos = Object.entries(datos.departamentos).flatMap(([departamento, ms]) => Object.entries(ms).map(([municipio, senal]) => ({ departamento, municipio, senal })));

  it("tiene los 771 del Anexo 2 y los 409 del RUD, con sus totales", () => {
    expect(todos.filter((t) => t.senal.anexo2)).toHaveLength(771);
    const rud = todos.flatMap((t) => t.senal.rud ?? []);
    expect(rud).toHaveLength(409);
    expect(rud.reduce((n, r) => n + r.familias, 0)).toBe(364_670);
  });

  it("todos los nombres existen en la DIVIPOLA", () => {
    for (const { departamento, municipio } of todos) expect(municipiosDe(departamento), `${municipio}, ${departamento}`).toContain(municipio);
  });

  it("distingue las tres señales y un municipio de otro departamento", () => {
    expect(textoSenalOxiR(senalOxiR("Risaralda", "Pereira")!)).toContain("47.211 familias");
    expect(textoSenalOxiR(senalOxiR("Antioquia", "Abriaquí")!)).toContain("Falta probar la afectación");
    expect(textoSenalOxiR(senalOxiR("Amazonas", "Leticia")!)).toContain("Solo cabe si se demuestra");
    expect(senalOxiR("Risaralda", "Cali")).toBeNull();
  });
});
