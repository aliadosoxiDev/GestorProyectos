import { describe, expect, it } from "vitest";
import { principalDelProyecto, tituloDeHilo, tituloVisible } from "./hilos";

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

describe("principalDelProyecto", () => {
  it("es el mismo en todas las etapas, y con uno por etapa, el de la más avanzada", () => {
    const idea = { principal: true, fase: "ideacion" as const };
    const formulacion = { principal: true, fase: "formulacion" as const };
    expect(principalDelProyecto([{ principal: false, fase: "formulacion" }, idea])).toBe(idea);
    expect(principalDelProyecto([idea, formulacion, { principal: true, fase: "estructuracion" }])).toBe(formulacion);
    expect(principalDelProyecto([])).toBeUndefined();
  });
});
