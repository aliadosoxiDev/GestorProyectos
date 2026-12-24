import { expect, it } from "vitest";
import acuerdo from "../../../../contenido/acuerdos-marco/dotaciones-escolares-iii.json";
import divipola from "../../../../contenido/divipola.json";
import { buscarItems, consultarAcuerdoMarco, tramosDe } from "./acuerdos-marco";

it("ubica el municipio en su región y en la nacional, con la zona del Anexo 3", () => {
  expect(tramosDe("Mocoa", "Putumayo").tramos).toEqual([
    { region: "Región 6", zona: 2 }, { region: "Región 8 - Nacional", zona: 2 },
  ]);
  expect(tramosDe("Bogotá").tramos.map((t) => t.region)).toContain("Bogotá D.C.");
  expect(() => tramosDe("Ciudad Inventada")).toThrow(/No se reconoce/);
});

it("asigna zona a todos los municipios de la DIVIPOLA salvo los que el anexo no trae", () => {
  const sinZona = divipola.flatMap((d) => d.municipios.filter((m) => !(acuerdo.zonas as Record<string, Record<string, unknown>>)[d.nombre]?.[m]));
  expect(sinZona).toEqual(["Nuevo Belén de Bajirá"]);
});

it("busca por código y por palabras, primero lo que coincide en el nombre", () => {
  expect(buscarItems("101").map((i) => i.nombre)).toEqual(["Aulas de Primaria"]);
  expect(buscarItems("aulas primaria")[0].codigo).toBe("101");
  expect(buscarItems("de la")).toEqual([]);
});

it("entrega cada ítem con precios ordenados y su mediana", () => {
  const { documentos, sinPrecio } = consultarAcuerdoMarco({ consulta: "101", municipio: "Manizales" });
  expect(sinPrecio).toEqual([]);
  const [texto] = documentos[0].paginas;
  const valores = acuerdo.items.find((i) => i.codigo === "101")!.precios["Región 1"]!["1"].map(([, valor]) => valor);
  expect(valores).toEqual([...valores].sort((a, b) => a - b));
  expect(texto).toContain("| Todas las ofertas del municipio |");
  expect(texto).toContain("antes de IVA");
  expect(texto).toMatch(/\| Región 1 \| Zona 1 \| \d+ \| [\d.]+ \| [\d.]+ \| [\d.]+ \|/);
});

it("con una palabra que el catálogo no usa, busca por las demás del nombre", () => {
  expect(buscarItems("aula bachillerato secundaria")[0]?.codigo).toBe("102");
  expect(buscarItems("excavadora hidráulica")).toEqual([]);
});
