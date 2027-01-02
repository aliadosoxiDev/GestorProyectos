import { describe, expect, it } from "vitest";
import { CATALOGOS_INSUMOS, centavosDelPresupuesto, proyectoCosteable } from "@test/fixtures/costo-insumos";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { armarCargue, type InsumosCargue } from "./cargue";

const PARAMETROS = [{ codigo: "prueba", catalogos: CATALOGOS_INSUMOS }];
const cargue = (cambios: Partial<InsumosCargue> = {}) =>
  armarCargue(
    {
      proyecto: { id: "p1", nombre: "Dotación escolar", departamento: "Risaralda", municipios: [] },
      modelo: { modelo: modeloCoherente(), version: 3 },
      presupuesto: { presupuesto: presupuestoCompleto, cronograma: null, version: 5 },
      ...cambios,
    },
    PARAMETROS,
  );
const completo = () => {
  const { modelo, presupuesto, cronograma } = proyectoCosteable();
  return { modelo: { modelo, version: 2 }, presupuesto: { presupuesto, cronograma, version: 1 } };
};

describe("armarCargue", () => {
  it("dice qué versión del modelo y del presupuesto leyó", () => {
    expect(cargue().proyecto).toEqual({ id: "p1", nombre: "Dotación escolar", version: "modelo 3, presupuesto 5" });
    expect(cargue({ modelo: null, presupuesto: null }).proyecto.version).toBe("sin modelo ni presupuesto");
  });

  it("entrega la cadena con el número de la MGA y el total del presupuesto", () => {
    const insumos = completo();
    const c = cargue(insumos);
    expect(c.faltan).toEqual([]);
    const { productos } = c.capitulos.cadenaDeValor!;
    expect(productos.map((p) => p.numero)).toEqual(["1.1", "1.2"]);
    const centavos = productos.flatMap((p) => p.actividades).reduce((a, x) => a + Math.round(x.total * 100), 0);
    expect(centavos).toBe(centavosDelPresupuesto(insumos.presupuesto.presupuesto));
  });

  it("nunca entrega la cadena de valor sin decir qué falta", () => {
    for (const c of [cargue(), cargue({ modelo: null }), cargue({ presupuesto: null })]) {
      expect(c.capitulos.cadenaDeValor).toBeNull();
      expect(c.faltan.length).toBeGreaterThan(0);
    }
  });

  it("cuenta lo primero que hay que hacer, no todo lo que vendría después", () => {
    expect(cargue({ modelo: null }).faltan).toEqual(["Hugo todavía no ha armado el modelo MGA de este proyecto."]);
    expect(cargue({ presupuesto: { presupuesto: null, cronograma: null, version: 1 } }).faltan).toEqual(["El proyecto no tiene presupuesto."]);
    const vacio = modeloCoherente();
    vacio.preparacion.productos = [];
    expect(cargue({ modelo: { modelo: vacio, version: 1 } }).faltan).toEqual(["El modelo MGA no tiene productos en la cadena de valor."]);
  });

  it("nombra el producto sin actividades y lo que le falta al presupuesto", () => {
    const modelo = modeloCoherente();
    modelo.preparacion.productos[0].actividades = [];
    const presupuesto = { ...presupuestoCompleto, componentes: [{ ...presupuestoCompleto.componentes[0], partidas: [partida({ valorUnitario: null })] }] };
    const { faltan } = cargue({ modelo: { modelo, version: 1 }, presupuesto: { presupuesto, cronograma: null, version: 1 } });
    expect(faltan).toEqual(expect.arrayContaining([`El producto «${modelo.preparacion.productos[0].nombre}» no tiene actividades.`, "Al presupuesto le faltan cifras."]));
  });

  it("no entrega nombres que la MGA rechaza, repetidos ni productos sin objetivo", () => {
    const insumos = completo();
    const [dotacion, obra] = insumos.modelo.modelo.preparacion.productos;
    dotacion.actividades[0].nombre = "Compra de pantallas de 65″";
    obra.actividades[1].nombre = obra.actividades[0].nombre;
    obra.objetivoId = null;
    const c = cargue(insumos);
    expect(c.capitulos.cadenaDeValor).toBeNull();
    expect(c.faltan).toHaveLength(3);
    expect(c.faltan.join(" ")).toMatch(/comillas.*objetivo específico.*dos actividades/);
  });
});
