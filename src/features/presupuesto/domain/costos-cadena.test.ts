import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "./calculo";
import { costosDeCadena } from "./costos-cadena";

/** Un producto por componente: la dotación cuesta más que la formación. */
function modelo() {
  const m = modeloCoherente();
  m.preparacion.productos.push({ ...m.preparacion.productos[0], id: "formacion", nombre: "Docentes formados", componenteId: "c2", indicadores: [], actividades: [] });
  return m;
}
const calculado = calcularPresupuesto(presupuestoCompleto);

describe("costosDeCadena", () => {
  it("el producto más costoso lleva los transversales y los productos suman el total", () => {
    const costos = costosDeCadena(modelo(), presupuestoCompleto);
    expect(costos.principalId).toBe("producto");
    expect(costos.productos.producto.transversales.map((t) => t.clave)).toEqual(["gerencia", "interventoria", "polizas", "fiducia", "contingente", "gmf"]);
    expect(costos.productos.formacion).toEqual({ actividades: [], sinRepartir: [{ id: "p2", concepto: "Taller" }], transversales: [], costo: calculado.componentes[1].subtotal });
    expect(costos.productos.producto.costo! + costos.productos.formacion.costo!).toBeCloseTo(calculado.total);
    expect(costos.total).toBeCloseTo(calculado.total);
    expect(costos.sinUbicar).toEqual([]);
  });

  it("manda el principal que eligió el equipo, aunque no tenga componente", () => {
    const m = modelo();
    m.preparacion.productos.push({ ...m.preparacion.productos[1], id: "apoyo", componenteId: null, principal: true });
    const costos = costosDeCadena(m, presupuestoCompleto);
    expect(costos.principalId).toBe("apoyo");
    expect(costos.productos.producto.costo).toBe(calculado.componentes[0].subtotal);
    expect(costos.productos.apoyo.costo).toBeCloseTo(calculado.total - calculado.costosDirectos);
  });

  it("no incluye lo que el presupuesto no lleva", () => {
    const costos = costosDeCadena(modelo(), { ...presupuestoCompleto, interventoria: null, encargoFiduciario: null, porcentajeContingente: 0 });
    expect(costos.productos.producto.transversales.map((t) => t.clave)).toEqual(["gerencia", "polizas", "gmf"]);
  });

  it("con cifras pendientes no da por cierto ni el costo ni el total", () => {
    const sinPrecio = { ...presupuestoCompleto, componentes: [{ ...presupuestoCompleto.componentes[0], partidas: [partida({ valorUnitario: null })] }, presupuestoCompleto.componentes[1]] };
    const costos = costosDeCadena(modelo(), sinPrecio);
    expect(costos.total).toBeNull();
    const principal = Object.values(costos.productos).find((p) => p.transversales.length > 0)!;
    expect(principal.costo).toBeNull();
    expect(principal.transversales.filter((t) => t.costo === null).map((t) => t.clave)).toEqual(["contingente", "gmf"]);
  });

  it("dice qué costos no quedaron en ningún producto", () => {
    const compartido = modelo();
    compartido.preparacion.productos[1].componenteId = "c1";
    const costos = costosDeCadena(compartido, presupuestoCompleto);
    expect(costos.productos.formacion.costo).toBeNull();
    expect(costos.sinUbicar).toEqual([expect.stringContaining("Dotación TIC costea 2 productos"), expect.stringContaining("Formación docente no tiene producto")]);

    const sinProductos = modeloCoherente();
    sinProductos.preparacion.productos = [];
    expect(costosDeCadena(sinProductos, presupuestoCompleto)).toMatchObject({ principalId: null, productos: {}, sinUbicar: expect.arrayContaining(["los costos transversales no tienen producto principal"]) });
  });
});
