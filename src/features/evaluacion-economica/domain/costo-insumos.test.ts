import { describe, expect, it } from "vitest";
import { CATALOGOS_INSUMOS, proyectoCosteable } from "@test/fixtures/costo-insumos";
import { partida } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { conceptosRpc } from "./clasificacion";
import { costearPorInsumo, type CostoPorInsumo } from "./costo-insumos";

const costear = (p: ReturnType<typeof proyectoCosteable>) => costearPorInsumo({ ...p, catalogos: CATALOGOS_INSUMOS });
const centavos = (pesos: number) => Math.round(pesos * 100);
const costosDe = (c: CostoPorInsumo) => c.productos!.flatMap((p) => p.actividades).flatMap((a) => a.costos);
const suma = (c: CostoPorInsumo) => costosDe(c).reduce((a, x) => a + centavos(x.valor), 0);

describe("costearPorInsumo", () => {
  it("suma el presupuesto al centavo, con dotación, obra, AIU y dos periodos", () => {
    const p = proyectoCosteable();
    const costeo = costear(p);
    expect(costeo.faltan).toEqual([]);
    expect(suma(costeo)).toBe(centavos(calcularPresupuesto(p.presupuesto).total));
    for (const a of costeo.productos!.flatMap((x) => x.actividades)) expect(a.costos.reduce((s, c) => s + centavos(c.valor), 0)).toBe(centavos(a.total));
    const enPrimerAnio = costosDe(costeo).filter((c) => c.periodo === 0).reduce((s, c) => s + c.valor, 0);
    expect(enPrimerAnio / (suma(costeo) / 100)).toBeCloseTo(12 / 15, 6);
  });

  it("separa el valor, el IVA y el flete de un ítem, y reparte el desglosado", () => {
    const p = proyectoCosteable();
    const [dotacion, obra] = costear({ ...p, cronograma: { actividades: [] } }).productos!;
    const por = (a: { costos: { insumo: string; valor: number }[] }) => Object.fromEntries(a.costos.map((c) => [c.insumo, c.valor]));
    const silla = por(dotacion.actividades[0]);
    expect(silla.Materiales).toBeCloseTo(583_333.31, 1);
    expect(silla["Impuestos, pagos de derechos, contribuciones, multas y sanciones"]).toBeCloseTo(583_333.31 * 0.19, 1);
    expect(silla.Transporte).toBeCloseTo(125_000.5, 1);
    const cubierta = por(obra.actividades[0]);
    expect(Object.keys(cubierta).sort()).toEqual(["Maquinaria y Equipo", "Mano de obra no calificada", "Materiales"].sort());
    expect(cubierta["Mano de obra no calificada"]).toBeCloseTo(60_000.1 * 41.7, 1);
  });

  it("suma al centavo presupuestos de cualquier forma", () => {
    let semilla = 7;
    const azar = (max: number) => ((semilla = (semilla * 48_271) % 2_147_483_647) / 2_147_483_647) * max;
    for (let i = 0; i < 300; i++) {
      const p = proyectoCosteable();
      for (const c of p.presupuesto.componentes) {
        for (const x of c.partidas) {
          if (x.id !== "cubierta") x.valorUnitario = Math.round(azar(9_000_000) * 100) / 100;
          x.cantidad = Math.round(azar(900) * 1000) / 1000;
          x.flete = azar(1) > 0.5 ? Math.round(azar(400_000) * 100) / 100 : 0;
          x.aplicaIva = !x.llevaAiu && azar(1) > 0.5;
        }
      }
      p.presupuesto.porcentajeContingente = azar(0.1);
      if (azar(1) > 0.7) p.presupuesto.gerencia = null;
      p.cronograma.actividades[0].semanas = 1 + Math.floor(azar(150));
      const costeo = costear(p);
      expect(costeo.faltan).toEqual([]);
      expect(suma(costeo)).toBe(centavos(calcularPresupuesto(p.presupuesto).total));
    }
  });

  it("con una sola actividad no hace falta decir qué ítems ejecuta", () => {
    const p = proyectoCosteable();
    for (const x of p.modelo.preparacion.productos) x.actividades = [{ ...x.actividades[0], partidaIds: undefined }];
    expect(costear(p).faltan).toEqual([]);
  });

  it("el principal sin componente lleva los transversales como sus actividades", () => {
    const p = proyectoCosteable();
    p.modelo.preparacion.productos.push({ ...p.modelo.preparacion.productos[0], id: "gerencia", nombre: "Gerencia", componenteId: null, principal: true, actividades: [] });
    const costeo = costear(p);
    expect(costeo.faltan).toEqual([]);
    expect(costeo.productos![2].actividades.length).toBeGreaterThan(3);
    expect(suma(costeo)).toBe(centavos(calcularPresupuesto(p.presupuesto).total));
  });

  it.each<[string, RegExp, (p: ReturnType<typeof proyectoCosteable>) => void]>([
    ["un ítem sin actividad", /falta decir qué actividad ejecuta «Silla»/, (p) => void (p.modelo.preparacion.productos[0].actividades[0].partidaIds = [])],
    ["una actividad que no ejecuta nada", /«Revisar» no tiene ítems/, (p) => void p.modelo.preparacion.productos[0].actividades.push({ id: "x", nombre: "Revisar", etapa: "inversion", cronogramaId: null })],
    ["un ítem sin insumo", /Falta el insumo de «Silla»/, (p) => void (p.modelo.evaluacion.clasificaciones = p.modelo.evaluacion.clasificaciones!.filter((c) => c.clave !== "partida:silla"))],
    ["la gerencia sin insumo", /Falta el insumo de «Gerencia»/, (p) => void (p.modelo.evaluacion.clasificaciones = p.modelo.evaluacion.clasificaciones!.filter((c) => c.clave !== "gerencia"))],
    ["un precio que cambió después del desglose", /«Cubierta» ya no suma/, (p) => void (p.presupuesto.componentes[1].partidas[0].valorUnitario = 190_000)],
    ["un insumo que la MGA no ofrece", /no ofrece el insumo Transferencias/, (p) => void (p.modelo.evaluacion.clasificaciones!.find((c) => c.clave === "aiu_utilidad")!.fila = 23)],
    ["un componente sin producto", /Extra no tiene producto/, (p) => void p.presupuesto.componentes.push({ id: "c3", nombre: "Extra", partidas: [partida()] })],
  ])("no entrega nada con %s", (_, mensaje, cambiar) => {
    const p = proyectoCosteable();
    cambiar(p);
    const { productos, faltan } = costear(p);
    expect(productos).toBeNull();
    expect(faltan).toHaveLength(1);
    expect(faltan[0]).toMatch(mensaje);
  });

  it("la cadena de valor cuesta cada actividad y la evaluación usa el mismo desglose", () => {
    const p = proyectoCosteable();
    const { productos } = costosDeCadena(p.modelo, p.presupuesto);
    expect(productos.obra.actividades[0]).toMatchObject({ partidaIds: ["cubierta"] });
    expect(productos.obra.actividades[0].costo).toBeCloseTo(180_000.35 * 41.7, 2);
    expect(conceptosRpc(p.modelo, p.presupuesto, CATALOGOS_INSUMOS).find((c) => c.clave === "partida:cubierta")?.partes?.map((x) => x.fila)).toEqual([4, 5, 9]);
  });
});
