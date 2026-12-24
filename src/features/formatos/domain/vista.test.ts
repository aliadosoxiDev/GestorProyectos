import { describe, expect, it } from "vitest";
import { FORMATOS } from "./catalogo";
import { vistaFormatos } from "./vista";

const plan: Parameters<typeof vistaFormatos>[1] = {
  formatos: [FORMATOS["cuadros-diagnostico-educacion"]],
  diferidos: [{ nombre: "Plantilla de requerimientos MGA", motivo: "Después", formato: "plantilla-requerimientos-mga" }],
  aplicables: ["cuadros-diagnostico-educacion", "plantilla-requerimientos-mga"],
};
const fila = (formato: string, estado: "listo" | "fallido" | "llenando", documento: unknown = null) => ({ formato, estado, documento, error: estado === "fallido" ? "Sin modelo" : null });

describe("vistaFormatos", () => {
  it("un intento fallido antes de su etapa vuelve a los que siguen, con su error", () => {
    const vista = vistaFormatos([fila("cuadros-diagnostico-educacion", "fallido"), fila("plantilla-requerimientos-mga", "fallido")], plan);
    expect(vista.formatos.map((f) => f.formato)).toEqual(["cuadros-diagnostico-educacion"]);
    expect(vista.diferidos).toEqual([{ ...plan.diferidos[0], error: "Sin modelo" }]);
  });

  it("un borrador pedido antes de su etapa se muestra con los llenados", () => {
    for (const adelantado of [fila("plantilla-requerimientos-mga", "llenando"), fila("plantilla-requerimientos-mga", "listo", {}), fila("plantilla-requerimientos-mga", "fallido", {})]) {
      const vista = vistaFormatos([fila("cuadros-diagnostico-educacion", "listo", {}), adelantado], plan);
      expect(vista.formatos).toHaveLength(2);
      expect(vista.diferidos).toEqual([]);
    }
  });

  it("ofrece el que ya toca y no está en la lista, salvo que no se haya llenado ninguno", () => {
    expect(vistaFormatos([fila("plantilla-requerimientos-mga", "listo", {})], plan).diferidos.map((d) => d.formato)).toEqual(["cuadros-diagnostico-educacion"]);
    expect(vistaFormatos([], plan).diferidos).toEqual(plan.diferidos);
  });
});
