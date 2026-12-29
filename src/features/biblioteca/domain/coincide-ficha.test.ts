import { describe, expect, it } from "vitest";
import { coincideFicha } from "./coincide-ficha";

const matriz = ["Anexo 8. Matriz de análisis de riesgos", "anexo-8-matriz.xlsx", "Obras por Impuestos", "OxI ordinaria"];

describe("coincideFicha", () => {
  it("encuentra palabras sueltas, en cualquier orden y sin tildes", () => {
    expect(coincideFicha(matriz, "matriz riesgos")).toBe(true);
    expect(coincideFicha(matriz, "riesgos ANALISIS")).toBe(true);
    expect(coincideFicha(matriz, "matriz para los riesgos")).toBe(true);
    expect(coincideFicha(matriz, "matriz convenio")).toBe(false);
  });

  it("encuentra mientras se escribe y por la etiqueta que se ve", () => {
    expect(coincideFicha(matriz, "matr")).toBe(true);
    expect(coincideFicha(matriz, "ordinaria")).toBe(true);
  });

  it("no confunde factibilidad con prefactibilidad", () => {
    expect(coincideFicha(["Lista en prefactibilidad"], "factibilidad")).toBe(false);
    expect(coincideFicha(["Lista en factibilidad"], "factibilidad")).toBe(true);
  });

  it("deja pasar todo sin búsqueda y nada si solo hay signos", () => {
    expect(coincideFicha(matriz, "  ")).toBe(true);
    expect(coincideFicha(matriz, "-")).toBe(false);
    expect(coincideFicha(matriz, "de")).toBe(true);
  });
});
