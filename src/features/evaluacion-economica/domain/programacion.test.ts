import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import type { Dato, ModeloMga } from "@/db/schema/modelos-mga";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { regionalizar, revisarFinanciacion } from "./programacion";

const confirmado = (valor: number | null): Dato<number> => ({ valor, respaldo: { tipo: "confirmado", por: "u1", cita: null }, actualizadoPor: "u1", actualizadoEn: "2026-12-19T00:00:00.000Z" });

const partida = (id: string, cantidad: number, distribucion?: PartidaPresupuesto["distribucion"]): PartidaPresupuesto => ({
  id,
  concepto: id,
  unidad: "unidad",
  valorUnitario: 1000,
  aplicaIva: false,
  flete: 0,
  cantidad,
  cantidadEstimada: false,
  fuentePrecio: null,
  fuenteCantidad: null,
  distribucion,
});

const presupuesto = (partidas: PartidaPresupuesto[], contingente = 0): Presupuesto => ({
  componentes: [{ id: "c1", nombre: "Dotación", partidas }],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: contingente,
  fuenteContingente: null,
});

/** Dos sitios en dos municipios, los dos del producto que costea el componente c1. */
function dosMunicipios(): ModeloMga {
  const m = modeloCoherente();
  m.sitios = [
    { ...m.sitios[0], id: "s1", nombre: "IE Mistrató", municipio: "Mistrató" },
    { ...m.sitios[0], id: "s2", nombre: "IE Belén", municipio: "Belén de Umbría" },
  ];
  m.preparacion.productos[0].sitioIds = ["s1", "s2"];
  return m;
}

describe("revisarFinanciacion", () => {
  const p = presupuesto([partida("p1", 10)]);
  const total = calcularPresupuesto(p).total;
  const conFuentes = (...valores: (number | null)[]): ModeloMga => {
    const m = modeloCoherente();
    m.programacion.fuentes = valores.map((v, i) => ({ id: `f${i}`, tipo: "oxi", entidad: `Fuente ${i}`, vigencia: 2027 + i, valor: confirmado(v) }));
    return m;
  };

  it("cuadra cuando las fuentes, todas con valor, suman el total", () => {
    const f = revisarFinanciacion(conFuentes(total - 4000, 4000), p);
    expect(f).toMatchObject({ total, suma: total, sinValor: 0, cuadra: true });
    expect(f.porVigencia).toEqual([
      { vigencia: 2027, valor: total - 4000 },
      { vigencia: 2028, valor: 4000 },
    ]);
  });

  it("no cuadra sin fuentes, con una sin valor o con otra suma", () => {
    expect(revisarFinanciacion(conFuentes(), p).cuadra).toBe(false);
    expect(revisarFinanciacion(conFuentes(total, null), p)).toMatchObject({ sinValor: 1, cuadra: false });
    expect(revisarFinanciacion(conFuentes(total - 10), p).cuadra).toBe(false);
  });

  it("sin total del presupuesto no compara", () => {
    expect(revisarFinanciacion(conFuentes(1), presupuesto([{ ...partida("p1", 1), valorUnitario: null }]))).toMatchObject({ total: null, cuadra: false });
  });
});

describe("regionalizar", () => {
  it("reparte cada partida entre los municipios de sus sitios por cantidades", () => {
    const p = presupuesto([partida("p1", 10, [{ sitioId: "s1", cantidad: 6 }, { sitioId: "s2", cantidad: 4 }])], 0.1);
    const r = regionalizar(dosMunicipios(), p)!;
    expect(r.municipios).toEqual([
      { municipio: "Mistrató", valor: 6000 },
      { municipio: "Belén de Umbría", valor: 4000 },
    ]);
    expect(r.sinRegionalizar).toBe(0);
    // El contingente y el GMF no tienen regla de reparto entre municipios.
    expect(r.transversales).toBeCloseTo(calcularPresupuesto(p).total - 10_000);
  });

  it("sin repartir y con varios municipios, queda sin regionalizar", () => {
    const r = regionalizar(dosMunicipios(), presupuesto([partida("p1", 10)]))!;
    expect(r.municipios).toEqual([]);
    expect(r.sinRegionalizar).toBe(10_000);
  });

  it("con un solo municipio, todo el valor va a él", () => {
    const p = presupuesto([partida("p1", 10)], 0.1);
    const r = regionalizar(modeloCoherente(), p)!;
    expect(r.municipios).toEqual([{ municipio: "Mistrató", valor: calcularPresupuesto(p).total }]);
    expect(r.transversales).toBe(0);
  });

  it("sin total del presupuesto no regionaliza", () => {
    expect(regionalizar(modeloCoherente(), null)).toBeNull();
  });
});
