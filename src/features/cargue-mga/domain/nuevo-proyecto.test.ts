import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { armarNuevoProyecto, type FichaCargue } from "./nuevo-proyecto";

const ficha = (cambios: Partial<FichaCargue> = {}): FichaCargue => ({
  nombre: "Dotación de bibliotecas escolares en los municipios de Apía y Belén de Umbría, Risaralda",
  departamento: "Risaralda",
  municipios: ["Apía", "Belén de Umbría"],
  ...cambios,
});
const armar = (cambios: Partial<FichaCargue> = {}) => armarNuevoProyecto(ficha(cambios), null);

describe("armarNuevoProyecto", () => {
  it("parte el nombre y deja la localización en su tabla", () => {
    expect(armar()).toMatchObject({
      proceso: "Dotación",
      objeto: "de bibliotecas escolares",
      localizaciones: [
        { region: "Andina", departamento: "Risaralda", municipio: "Apía" },
        { region: "Andina", departamento: "Risaralda", municipio: "Belén de Umbría" },
      ],
      tipoInversion: "Territorial",
      tipologia: "A - PIIP - Bienes y Servicios",
    });
  });

  it.each([
    ["ADECUACION y mejoramiento de parques en el municipio de Apía", "Adecuación", "y mejoramiento de parques"],
    ["Mejoramiento de vías terciarias del municipio de Apía, departamento de Risaralda.", "Mejoramiento", "de vías terciarias"],
    ["Construcción de placa huella en la vereda El Roble de Apía", "Construcción", "de placa huella en la vereda El Roble de Apía"],
    ["Dotación de la Institución Educativa Risaralda", "Dotación", "de la Institución Educativa Risaralda"],
    ["Dotación de la Casa de la Cultura de Apía", "Dotación", "de la Casa de la Cultura de Apía"],
    ["Suministro de equipos en Pereira y Apía", "Suministro", "de equipos en Pereira y Apía"],
  ])("solo quita la localización del final si es la del proyecto: %s", (nombre, proceso, objeto) => {
    expect(armar({ nombre })).toMatchObject({ proceso, objeto });
  });

  it("no inventa el proceso ni el objeto", () => {
    for (const nombre of ["[Prueba] Bibliotecas de Apía", "Dotación en Apía", "Dotación de la escuela “El Roble”", `Dotación ${"a".repeat(1001)}`]) {
      const n = armar({ nombre });
      expect(n.objeto).toBeNull();
      expect(n.faltan).toHaveLength(2);
    }
    expect(armar({ nombre: "Bibliotecas de Apía" }).proceso).toBeNull();
  });

  it("todo departamento tiene su región, y Bogotá va en Cundinamarca", () => {
    for (const departamento of NOMBRES_DEPARTAMENTOS) {
      const { localizaciones, faltan } = armar({ departamento, municipios: [] });
      expect([departamento, localizaciones.length, faltan.length]).toEqual([departamento, 1, 1]);
    }
    expect(armar({ departamento: "Bogotá, D.C.", municipios: ["Bogotá, D.C."] }).localizaciones).toEqual([{ region: "Andina", departamento: "Cundinamarca", municipio: "Bogotá, D.C." }]);
  });

  it("lleva los demás departamentos y dice si no hay ninguno", () => {
    const varios = armar({ otrosTerritorios: [{ departamento: "Chocó", municipios: [], entidad: null }] });
    expect(varios.localizaciones.at(-1)).toEqual({ region: "Pacífico", departamento: "Chocó", municipio: null });
    expect(armar({ departamento: null, municipios: [] }).faltan.join(" ")).toMatch(/departamento/);
  });

  it("solo trae el producto principal si se sabe cuál es y tiene código", () => {
    const modelo = modeloCoherente();
    const [producto] = modelo.preparacion.productos;
    expect(armarNuevoProyecto(ficha(), modelo)).toMatchObject({ producto: null, faltan: [expect.stringMatching(/código del DNP/)] });
    producto.codigoDnp = "2201069";
    expect(armarNuevoProyecto(ficha(), modelo)).toMatchObject({ producto: { codigo: "2201069", nombre: producto.nombre }, faltan: [] });
    modelo.preparacion.productos.push({ ...producto, id: "otro", codigoDnp: "2201062" });
    expect(armarNuevoProyecto(ficha(), modelo)).toMatchObject({ producto: null, faltan: [expect.stringMatching(/elegir el principal/)] });
    modelo.preparacion.productos[1].principal = true;
    expect(armarNuevoProyecto(ficha(), modelo).producto?.codigo).toBe("2201062");
  });
});
