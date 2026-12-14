import { expect, it } from "vitest";
import divipola from "../../contenido/divipola.json";
import { ALIAS_DEPARTAMENTOS, ALIAS_MUNICIPIOS, departamentoConsultable, municipioConsultable } from "./territorio";

it("reconoce el nombre oficial y los de SECOP, con y sin tildes", () => {
  for (const escrito of ["Mocoa", "san miguel de mocoa", "SAN MIGUEL AGREDA DE MOCOA"]) {
    expect(municipioConsultable(escrito)).toMatchObject({ nombre: "Mocoa", departamento: "Putumayo" });
  }
  const { variantes } = municipioConsultable("Puerto Asis");
  expect(variantes).toEqual(["PUERTO ASÍS", "PUERTO ASIS"]);
});

it("no confunde San Miguel de Putumayo con Mocoa ni mezcla homónimos", () => {
  expect(municipioConsultable("San Miguel", "Putumayo").variantes).not.toContain("SAN MIGUEL DE MOCOA");
  expect(() => municipioConsultable("San Miguel")).toThrow("Putumayo");
  expect(() => municipioConsultable("El Guamo")).toThrow("Bolívar");
  expect(municipioConsultable("El Guamo", "Tolima").nombre).toBe("Guamo");
});

it("consulta tal cual un nombre que no está en la DIVIPOLA", () => {
  expect(municipioConsultable("Tres Esquinas")).toEqual({ nombre: null, departamento: null, variantes: ["TRES ESQUINAS"] });
  expect(departamentoConsultable("Nacional").nombre).toBeNull();
});

it("cada alias apunta a un municipio y un departamento que existen", () => {
  for (const [departamento, municipios] of Object.entries(ALIAS_MUNICIPIOS)) {
    const dep = divipola.find((d) => d.nombre === departamento);
    expect(dep, departamento).toBeDefined();
    for (const municipio of Object.keys(municipios)) expect(dep!.municipios, municipio).toContain(municipio);
  }
  for (const departamento of Object.keys(ALIAS_DEPARTAMENTOS)) expect(divipola.map((d) => d.nombre)).toContain(departamento);
});
