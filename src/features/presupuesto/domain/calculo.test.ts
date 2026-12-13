import { describe, expect, it } from "vitest";
import type { EquipoCosteado, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { calcularEquipo, calcularPartida, calcularPresupuesto } from "./calculo";

const partida = (datos: Partial<PartidaPresupuesto> = {}): PartidaPresupuesto => ({
  id: "1.1",
  concepto: "Portátil",
  unidad: "Unidad",
  valorUnitario: 1000,
  aplicaIva: true,
  flete: 0,
  cantidad: 10,
  cantidadEstimada: false,
  fuentePrecio: null,
  fuenteCantidad: null,
  ...datos,
});

const equipo = (datos: Partial<EquipoCosteado> = {}): EquipoCosteado => ({
  integrantes: [{ id: "1.1", rol: "Director", perfil: "", dedicacion: 1, valorMensual: 1000, meses: 10, fuente: null }],
  factorMultiplicador: 2,
  logisticos: { concepto: "Viajes", valorUnitario: 500, cantidad: 2 },
  porcentajeAdministracion: 0.1,
  porcentajeUtilidad: 0.05,
  fuente: null,
  ...datos,
});

const sinTransversales: Presupuesto = {
  componentes: [],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0,
  fuenteContingente: null,
};

/** Diferencia menor a un peso: el ejemplo redondea en las celdas intermedias. */
const casi = (real: number, esperado: number) => expect(Math.abs(real - esperado)).toBeLessThan(1);

describe("calcularPartida", () => {
  it("suma el IVA al valor unitario, multiplica por la cantidad y suma el flete del ítem", () => {
    expect(calcularPartida(partida({ flete: 300 }))).toMatchObject({ iva: 190, total: 1190 * 10 + 300 });
  });

  it("da lo mismo que el ítem 1.6 del presupuesto de ejemplo", () => {
    const mueble = calcularPartida(partida({ valorUnitario: 1_188_402.95, cantidad: 75 }));
    casi(mueble.iva, 225_796.56);
    casi(mueble.total, 106_064_963.25);
  });

  it("sin IVA, y sin precio o cantidad cuenta 0", () => {
    expect(calcularPartida(partida({ aplicaIva: false })).total).toBe(10_000);
    expect(calcularPartida(partida({ valorUnitario: null, flete: 50 })).total).toBe(50);
    expect(calcularPartida(partida({ cantidad: null })).total).toBe(0);
  });
});

describe("calcularEquipo", () => {
  it("reproduce la hoja de gerencia del ejemplo: administración sobre personal más logísticos", () => {
    const gerencia = calcularEquipo(
      equipo({
        integrantes: [{ id: "1", rol: "Equipo", perfil: "", dedicacion: 1, valorMensual: 265_833_818, meses: 1, fuente: null }],
        factorMultiplicador: 1.5,
        logisticos: { concepto: "Viajes equipo de 3 personas", valorUnitario: 20_375_000, cantidad: 3 },
        porcentajeAdministracion: 0.08,
        porcentajeUtilidad: null,
      }),
      "gerencia",
    );
    casi(gerencia.totalPersonal, 398_750_727);
    expect(gerencia.logisticos).toBe(61_125_000);
    casi(gerencia.administracion, 36_790_058);
    casi(gerencia.subtotal, 496_665_785);
    // El ejemplo trae centavos en el personal que el texto de la biblioteca no muestra.
    expect(Math.abs(gerencia.total - 591_032_284.7)).toBeLessThan(2);
  });

  it("en interventoría, administración y utilidad van sobre el personal", () => {
    const r = calcularEquipo(equipo({ integrantes: [{ id: "1", rol: "Director", perfil: "", dedicacion: 0.5, valorMensual: 1000, meses: 10, fuente: null }] }), "interventoria");
    expect(r.subtotalPersonal).toBe(5000);
    expect(r.totalPersonal).toBe(10_000);
    expect(r.administracion).toBe(1000);
    expect(r.utilidad).toBe(500);
    expect(r.subtotal).toBe(10_000 + 1000 + 1000 + 500);
    expect(r.total).toBeCloseTo(12_500 * 1.19);
  });

  it("en gerencia no hay utilidad aparte", () => {
    const r = calcularEquipo(equipo(), "gerencia");
    expect(r.utilidad).toBe(0);
    expect(r.administracion).toBeCloseTo((20_000 + 1000) * 0.1);
  });
});

describe("calcularPresupuesto", () => {
  it("el contingente va sobre los costos directos y el GMF es el 4 por mil del subtotal general", () => {
    const r = calcularPresupuesto({
      ...sinTransversales,
      componentes: [
        { id: "c1", nombre: "Dotación", partidas: [partida({ aplicaIva: false, valorUnitario: 100_000, cantidad: 10 })] },
        { id: "c2", nombre: "Formación", partidas: [partida({ id: "2.1", aplicaIva: false, valorUnitario: 50_000, cantidad: 2 })] },
      ],
      polizas: { valor: 10_000, fuente: null },
      encargoFiduciario: { valorMensual: 1000, meses: 15, fuente: null },
      porcentajeContingente: 0.1,
      fuenteContingente: null,
    });
    expect(r.componentes.map((c) => c.subtotal)).toEqual([1_000_000, 100_000]);
    expect(r.costosDirectos).toBe(1_100_000);
    expect(r.contingente).toBeCloseTo(110_000);
    expect(r.polizas.total).toBeCloseTo(11_900);
    expect(r.encargoFiduciario).toBe(15_000);
    expect(r.subtotalTransversales).toBeCloseTo(110_000 + 11_900 + 15_000);
    expect(r.subtotalGeneral).toBeCloseTo(1_100_000 + 136_900);
    expect(r.gmf).toBeCloseTo(1_236_900 * 0.004);
    expect(r.total).toBeCloseTo(1_236_900 * 1.004);
  });

  it("da el GMF y el total del presupuesto de ejemplo", () => {
    const r = calcularPresupuesto({
      ...sinTransversales,
      componentes: [{ id: "c1", nombre: "Todo", partidas: [partida({ aplicaIva: false, valorUnitario: 10_395_058_933, cantidad: 1 })] }],
    });
    casi(r.gmf, 41_580_236);
    casi(r.total, 10_436_639_169.28);
  });

  it("suma gerencia e interventoría a los costos transversales", () => {
    const r = calcularPresupuesto({ ...sinTransversales, gerencia: equipo(), interventoria: equipo() });
    expect(r.subtotalTransversales).toBeCloseTo(r.gerencia!.total + r.interventoria!.total);
  });
});
