import { describe, expect, it } from "vitest";
import { CARPETAS, motivoSinEmpezar, rutaEscritorio, ubicacionEn } from "./escritorio";

describe("escritorio del proyecto", () => {
  it("cada carpeta y cada pieza se reconoce por su ruta", () => {
    for (const carpeta of CARPETAS) {
      expect(ubicacionEn(rutaEscritorio("abc", carpeta.id))).toEqual({ carpeta, pieza: null });
      for (const pieza of carpeta.piezas) {
        expect(ubicacionEn(rutaEscritorio("abc", carpeta.id, pieza.id))).toEqual({ carpeta, pieza });
      }
    }
  });

  it("la raíz y una ruta desconocida son la entrada", () => {
    expect(rutaEscritorio("abc")).toBe("/proyectos/abc");
    expect(ubicacionEn("/proyectos/abc")).toEqual({ carpeta: null, pieza: null });
    expect(ubicacionEn("/proyectos/abc/otra")).toEqual({ carpeta: null, pieza: null });
  });

  it("dice qué falta para empezar solo antes de la etapa de la carpeta", () => {
    expect(motivoSinEmpezar("presupuesto", "ideacion")).toContain("Estructuración");
    expect(motivoSinEmpezar("documento", "en_revision")).toContain("Formulación");
    expect(motivoSinEmpezar("presupuesto", "expediente")).toBeNull();
    expect(motivoSinEmpezar("certificados", "ideacion")).toBeNull();
    expect(motivoSinEmpezar("radicacion", "radicado")).toBeNull();
  });
});
