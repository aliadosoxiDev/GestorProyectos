import { describe, expect, it } from "vitest";
import { tituloDeHilo, tituloVisible } from "./hilos";

describe("tituloDeHilo", () => {
  it("usa el primer mensaje en una línea y lo recorta", () => {
    expect(tituloDeHilo("  ¿De dónde sale\n la población?  ")).toBe("¿De dónde sale la población?");
    const largo = tituloDeHilo("Busca la cifra de estudiantes matriculados en las sedes rurales de Planadas según el SIMAT");
    expect(largo.length).toBeLessThanOrEqual(60);
    expect(largo.endsWith("…")).toBe(true);
    expect(tituloDeHilo("   ")).toBe("Chat nuevo");
  });
});

describe("tituloVisible", () => {
  it("llama igual a todo principal, aunque guarde el nombre de antes", () => {
    expect(tituloVisible({ titulo: "Hilo principal", principal: true })).toBe("Chat principal");
    expect(tituloVisible({ titulo: "Costos de la fibra", principal: false })).toBe("Costos de la fibra");
  });
});
