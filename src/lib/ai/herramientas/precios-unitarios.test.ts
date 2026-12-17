import { expect, it } from "vitest";
import risaralda from "../../../../contenido/precios-unitarios/risaralda.json";
import { buscarItemsApu, consultarPreciosUnitarios, departamentoDe } from "./precios-unitarios";

it("cada ítem cuadra con la suma de su análisis", () => {
  for (const item of risaralda.items) {
    const suma = item.componentes.reduce((s, c) => s + Number(c[6]), 0);
    expect(Math.abs(suma - item.valor), item.codigo).toBeLessThanOrEqual(item.componentes.length + 1);
    expect(item.descripcion, item.codigo).not.toBe("");
    expect(item.unidad, item.codigo).not.toBe("");
  }
});

it("ubica el departamento por el municipio o por su nombre", () => {
  expect(departamentoDe({ municipio: "Santa Rosa de Cabal" })).toEqual({ municipio: "Santa Rosa de Cabal", departamento: "Risaralda" });
  expect(departamentoDe({ departamento: "risaralda" })).toEqual({ municipio: null, departamento: "Risaralda" });
  expect(() => departamentoDe({})).toThrow(/Indica el municipio/);
});

it("busca por código y por palabras, primero lo que coincide en la descripción", () => {
  expect(buscarItemsApu(risaralda, "1-01-05").map((i) => i.descripcion)).toEqual(["Localización y replanteo"]);
  expect(buscarItemsApu(risaralda, "03.01.01")[0].codigo).toBe("3-01-01");
  expect(buscarItemsApu(risaralda, "localización replanteo")[0].codigo).toBe("1-01-05");
  expect(buscarItemsApu(risaralda, "de la")).toEqual([]);
});

it("entrega el ítem con su análisis y avisa el ajuste fuera de Pereira", () => {
  const { documentos } = consultarPreciosUnitarios({ consulta: "1-01-05", municipio: "Apía" });
  const [texto] = documentos[0].paginas;
  expect(texto).toContain("Valor unitario: $ 1.503 por M2, costo directo sin AIU.");
  expect(texto).toContain("| Total | | M2 | | | | 1.503 |");
  expect(texto).toContain("El proyecto está en Apía");
  expect(consultarPreciosUnitarios({ consulta: "1-01-05", municipio: "Pereira" }).documentos[0].paginas[0]).not.toContain("El proyecto está en");
});

it("sin listado del departamento, sugiere los que hay", () => {
  expect(() => consultarPreciosUnitarios({ consulta: "concreto", municipio: "Manizales" })).toThrow(/No hay listado .* Caldas\. Hay para Risaralda/);
});
