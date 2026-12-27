import { describe, expect, it } from "vitest";
import type { Presupuesto } from "@/db/schema";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { cronogramaCompleto, partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { presupuestoSchema } from "../schemas";
import { textoPresupuesto } from "../texto-agentes";
import { alertasPresupuesto } from "./alertas";
import { calcularPresupuesto, presupuestoIncompleto } from "./calculo";
import { conservarEdicionesDelEquipo } from "./conservar-ediciones";
import { costosDeCadena } from "./costos-cadena";
import { aplicarEdicion } from "./edicion";
import { pesos } from "./pesos";
import { vaciosDe } from "./vacios";

const obra = (id: string, valorUnitario: number) => partida({ id, concepto: `Obra ${id}`, aplicaIva: false, llevaAiu: true, valorUnitario, cantidad: 1 });
/** Las cifras del formulario de San Rafael, con la obra en dos componentes y un plan que no lleva AIU. */
const presupuesto: Presupuesto = {
  ...presupuestoCompleto,
  componentes: [
    { id: "c1", nombre: "Pavimento", partidas: [obra("p1", 18_000_000_000), partida({ id: "p3", concepto: "Plan ambiental", aplicaIva: false, valorUnitario: 132_708_378, cantidad: 1 })] },
    { id: "c2", nombre: "Drenaje", partidas: [obra("p2", 918_821_646)] },
  ],
  aiu: { administracion: 0.2214014, imprevistos: 0.02, utilidad: 0.05, fuente: { origen: "expediente", referencia: "AIU.pdf", fecha: null } },
};
const calculado = calcularPresupuesto(presupuesto);
const alertas = (p: Presupuesto) => alertasPresupuesto({ presupuesto: p, cronograma: cronogramaCompleto, opcion: "fiducia", fase: "factibilidad", tipologia: null, costoEstimado: null }).map((a) => a.codigo);

describe("AIU de la obra", () => {
  it("va sobre la obra, con IVA solo en la utilidad, y hace parte de los costos directos", () => {
    expect(calculado.aiu!.base).toBe(18_918_821_646);
    expect(Math.abs(calculado.aiu!.total - (5_512_970_471 + 179_728_806))).toBeLessThan(1_000);
    expect(calculado.costosDirectos).toBeCloseTo(18_918_821_646 + 132_708_378 + calculado.aiu!.total, 2);
    expect(calculado.contingente).toBeCloseTo(calculado.costosDirectos * 0.05, 2);
    expect(calculado.componentes[0].aiu + calculado.componentes[1].aiu).toBeCloseTo(calculado.aiu!.total, 2);
    expect(presupuestoSchema.safeParse(presupuesto).success).toBe(true);
  });

  it("en la cadena de valor cada producto lleva el AIU de su obra y la suma sigue siendo el total", () => {
    const modelo = modeloCoherente();
    const base = { ...modelo.preparacion.productos[0], principal: false };
    modelo.preparacion.productos = [{ ...base, id: "a", componenteId: "c1" }, { ...base, id: "b", componenteId: "c2" }];
    const costos = costosDeCadena(modelo, presupuesto);
    expect(costos.productos.b.transversales.map((t) => t.clave)).toEqual(["aiu"]);
    expect(costos.productos.a.costo! + costos.productos.b.costo!).toBeCloseTo(calculado.total, 0);
  });

  it("sale en lo que lee Hugo", () => {
    expect(textoPresupuesto({ presupuesto, cronograma: null, opcion: null, fase: null, tipologia: null })).toContain(`AIU de la obra: ${pesos(calculado.aiu!.total)}`);
  });

  it("obra sin porcentajes deja el presupuesto incompleto y se puede llenar", () => {
    const sin = { ...presupuesto, aiu: { administracion: null, imprevistos: 0.02, utilidad: 0.05, fuente: null } };
    expect(presupuestoIncompleto(sin)).toBe(true);
    expect(alertas(sin)).toContain("aiu_incompleto");
    expect(vaciosDe(sin).map((v) => v.clave)).toContain("aiu:administracion");
    expect(alertas(presupuesto)).not.toContain("aiu_incompleto");
  });

  it("avisa si el AIU está además como ítem", () => {
    const repetido = { ...presupuesto, componentes: [...presupuesto.componentes, { id: "c3", nombre: "Otros", partidas: [partida({ id: "p9", concepto: "Administración, imprevistos y utilidad" })] }] };
    expect(alertas(repetido)).toContain("transversal_duplicado");
  });

  it("el equipo marca la obra y pone los porcentajes, y volver a armar los respeta", () => {
    const paula = { origen: "equipo" as const, referencia: "Paula", fecha: "2026-12-27" };
    const marcado = aplicarEdicion(presupuestoCompleto, { campo: "partida_aiu", partidaId: "p1", llevaAiu: true }, paula)!;
    expect(marcado.componentes[0].partidas[0]).toMatchObject({ llevaAiu: true, aplicaIva: false });
    expect(marcado.aiu).toEqual({ administracion: null, imprevistos: null, utilidad: null, fuente: null });
    const lleno = aplicarEdicion(marcado, { campo: "aiu_utilidad", valor: 0.05 }, paula)!;
    const rearmado = conservarEdicionesDelEquipo(lleno, presupuestoCompleto);
    expect(rearmado.aiu).toMatchObject({ utilidad: 0.05, fuente: paula });
    expect(rearmado.componentes[0].partidas[0].llevaAiu).toBe(true);
    const conIva = aplicarEdicion(lleno, { campo: "partida_iva", partidaId: "p1", aplicaIva: true }, paula)!;
    expect(calcularPresupuesto(conIva).aiu).toBeNull();
  });
});
