import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { armarCargue, type InsumosCargue } from "./cargue";

const SIN_COSTO = "Hugo todavía no calcula el costo de cada actividad por insumo.";
const cargue = (cambios: Partial<InsumosCargue> = {}) =>
  armarCargue({
    proyecto: { id: "p1", nombre: "Dotación escolar" },
    modelo: { modelo: modeloCoherente(), version: 3 },
    presupuesto: { presupuesto: presupuestoCompleto, version: 5 },
    ...cambios,
  });

describe("armarCargue", () => {
  it("dice qué versión del modelo y del presupuesto leyó", () => {
    expect(cargue().proyecto).toEqual({ id: "p1", nombre: "Dotación escolar", version: "modelo 3, presupuesto 5" });
    expect(cargue({ modelo: null, presupuesto: null }).proyecto.version).toBe("sin modelo ni presupuesto");
  });

  it("nunca entrega la cadena de valor sin decir qué falta", () => {
    for (const c of [cargue(), cargue({ modelo: null }), cargue({ presupuesto: null })]) {
      expect(c.capitulos.cadenaDeValor).toBeNull();
      expect(c.faltan.length).toBeGreaterThan(0);
    }
    expect(cargue().faltan).toContain(SIN_COSTO);
  });

  it("cuenta lo primero que hay que hacer, no todo lo que vendría después", () => {
    expect(cargue({ modelo: null }).faltan).toEqual(["Hugo todavía no ha armado el modelo MGA de este proyecto."]);
    const vacio = modeloCoherente();
    vacio.preparacion.productos = [];
    expect(cargue({ modelo: { modelo: vacio, version: 1 } }).faltan).toEqual(["El modelo MGA no tiene productos en la cadena de valor."]);
  });

  it("nombra el producto sin actividades y lo que le falta al presupuesto", () => {
    const modelo = modeloCoherente();
    modelo.preparacion.productos[0].actividades = [];
    const presupuesto = { ...presupuestoCompleto, componentes: [{ ...presupuestoCompleto.componentes[0], partidas: [partida({ valorUnitario: null })] }] };
    const { faltan } = cargue({ modelo: { modelo, version: 1 }, presupuesto: { presupuesto, version: 1 } });
    expect(faltan).toEqual([`El producto «${modelo.preparacion.productos[0].nombre}» no tiene actividades.`, "Al presupuesto le faltan cifras.", SIN_COSTO]);
    expect(cargue({ presupuesto: { presupuesto: null, version: 1 } }).faltan).toContain("El proyecto no tiene presupuesto.");
  });
});
