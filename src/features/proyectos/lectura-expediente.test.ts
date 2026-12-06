import { describe, expect, it } from "vitest";
import { buscarOpcion, camposTerminados, normalizarCampo, type CampoLectura } from "./lectura-expediente";

const sinDepartamento = { departamento: null };

describe("buscarOpcion", () => {
  it("encuentra el valor sin importar tildes ni mayúsculas", () => {
    expect(buscarOpcion(["Nariño", "Antioquia"], "NARINO")).toBe("Nariño");
  });

  it("acepta el inicio de un nombre si solo hay uno que empiece así", () => {
    expect(buscarOpcion(["Valle del Cauca", "Vaupés"], "Valle")).toBe("Valle del Cauca");
    expect(buscarOpcion(["San Andrés de Tumaco", "San Andrés de Cuerquía"], "San Andrés")).toBeNull();
  });

  it("no inventa coincidencias", () => {
    expect(buscarOpcion(["Nariño"], "Cauca")).toBeNull();
    expect(buscarOpcion(["Nariño"], "  ")).toBeNull();
  });
});

describe("normalizarCampo", () => {
  it("lleva departamento y municipios a los nombres de DIVIPOLA", () => {
    expect(normalizarCampo("departamento", "narino", sinDepartamento)).toBe("Nariño");
    expect(normalizarCampo("municipios", ["Tumaco", "pasto", "Medellín"], { departamento: "Nariño" })).toEqual([
      "San Andrés de Tumaco",
      "Pasto",
    ]);
  });

  it("no da municipios sin departamento", () => {
    expect(normalizarCampo("municipios", ["Pasto"], sinDepartamento)).toBeNull();
  });

  it("deja el BPIN solo con dígitos y descarta los que no parecen uno", () => {
    expect(normalizarCampo("bpin", "2025-0000-4001-3", sinDepartamento)).toBe("2025000040013");
    expect(normalizarCampo("bpin", "123", sinDepartamento)).toBeNull();
  });

  it("solo acepta valores de los catálogos", () => {
    expect(normalizarCampo("fase", "factibilidad", sinDepartamento)).toBe("factibilidad");
    expect(normalizarCampo("fase", "diseño", sinDepartamento)).toBeNull();
    expect(normalizarCampo("modalidad", null, sinDepartamento)).toBeNull();
    expect(normalizarCampo("tipologia", "educacion_computo_tic", sinDepartamento)).toBe("educacion_computo_tic");
    expect(normalizarCampo("tipologia", "TIC", sinDepartamento)).toBeNull();
  });

  it("limpia los signos que la pantalla no muestra", () => {
    expect(normalizarCampo("nombre", "Dotación escolar — Tumaco; sedes rurales", sinDepartamento)).toBe(
      "Dotación escolar, Tumaco, sedes rurales",
    );
  });
});

describe("camposTerminados", () => {
  it("da por terminado un campo cuando el modelo empieza el siguiente", () => {
    const entregados = new Set<CampoLectura>();
    expect(camposTerminados({ nombre: { valor: "Dot" } }, entregados)).toEqual([]);
    expect(camposTerminados({ nombre: { valor: "Dotación" }, bpin: {} }, entregados)).toEqual(["nombre"]);
  });

  it("no repite los ya entregados", () => {
    const entregados = new Set<CampoLectura>(["nombre"]);
    expect(camposTerminados({ nombre: {}, bpin: {}, descripcion: {} }, entregados)).toEqual(["bpin"]);
  });
});
