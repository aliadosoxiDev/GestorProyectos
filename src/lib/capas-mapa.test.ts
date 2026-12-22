import { describe, expect, it } from "vitest";
import { agruparCapas, piezaDeCapa } from "./capas-mapa";

describe("piezaDeCapa", () => {
  it("reconoce los archivos de una capa, sin importar mayúsculas", () => {
    expect(piezaDeCapa("AreaInfluencia.SHP")).toEqual({ capa: "AreaInfluencia", extension: "shp" });
    expect(piezaDeCapa("Area.v2.dbf")).toEqual({ capa: "Area.v2", extension: "dbf" });
    expect(piezaDeCapa("Area.shp.xml")).toEqual({ capa: "Area", extension: "shp.xml" });
    expect(piezaDeCapa("factura.xml")).toBeNull();
    expect(piezaDeCapa("plano.pdf")).toBeNull();
  });
});

describe("agruparCapas", () => {
  it("junta por carpeta y nombre y deja aparte el resto", () => {
    const archivos = ["a/Area.shp", "a/area.dbf", "b/Area.shp", "b/plano.pdf"].map((ruta) => ({ ruta, name: ruta.split("/")[1]! }));
    const { capas, resto } = agruparCapas(archivos, (a) => a.ruta.split("/")[0]!);
    expect(capas.map((c) => c.archivos.map((a) => a.ruta))).toEqual([["a/Area.shp", "a/area.dbf"], ["b/Area.shp"]]);
    expect(resto.map((a) => a.name)).toEqual(["plano.pdf"]);
  });
});
