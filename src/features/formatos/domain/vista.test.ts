import { describe, expect, it } from "vitest";
import { FORMATOS } from "./catalogo";
import { vistaFormatos } from "./vista";

const plan: Parameters<typeof vistaFormatos>[1] = {
  formatos: [FORMATOS["cuadros-diagnostico-educacion"]],
  diferidos: [{ nombre: "Plantilla de requerimientos MGA", motivo: "Después", formato: "plantilla-requerimientos-mga" }],
  enExpediente: [],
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

  it("uno que trajo el equipo no se mezcla con los llenados, salvo que Hugo también tenga uno", () => {
    const enExpediente = [{ nombre: "Cuadros", formato: "cuadros-diagnostico-educacion" as const, archivos: [{ id: "a", nombre: "Cuadros diagnóstico.xlsx" }] }];
    const conEquipo = { ...plan, formatos: [], enExpediente };
    // Si alguien quita del expediente el de Hugo, vuelve a contar solo el del equipo.
    for (const fila_ of [[], [fila("cuadros-diagnostico-educacion", "listo")], [fila("cuadros-diagnostico-educacion", "fallido")]]) {
      expect(vistaFormatos(fila_, conEquipo)).toMatchObject({ formatos: [], enExpediente, porLlenar: false });
    }
    const conDeHugo = vistaFormatos([fila("cuadros-diagnostico-educacion", "listo", {})], conEquipo);
    expect(conDeHugo.formatos).toHaveLength(1);
    expect(conDeHugo.enExpediente).toEqual([]);
  });

  it("ofrece el que ya toca y no está en la lista, salvo que no se haya llenado ninguno", () => {
    expect(vistaFormatos([fila("plantilla-requerimientos-mga", "listo", {})], plan).diferidos.map((d) => d.formato)).toEqual(["cuadros-diagnostico-educacion"]);
    expect(vistaFormatos([], plan).diferidos).toEqual(plan.diferidos);
  });
});
