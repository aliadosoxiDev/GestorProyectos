import catalogos from "../../../../contenido/catalogos-rpc-mga.json";
import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import type { Cronograma, Presupuesto } from "@/db/schema";
import type { BeneficioMga, Dato, ModeloMga } from "@/db/schema/modelos-mga";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { costoAnualEquivalente, evaluarProyecto, inversionPorAnio, tasaInterna, valorPresente, type Parametros } from "./flujo";

const confirmado = (valor: number): Dato<number> => ({ valor, respaldo: { tipo: "confirmado", por: "u1", cita: null }, actualizadoPor: "u1", actualizadoEn: "2026-12-19T00:00:00.000Z" });
const sinRespaldo = (valor: number): Dato<number> => ({ valor, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: null, actualizadoEn: "2026-12-19T00:00:00.000Z" });

/** Un presupuesto de una partida, sin IVA, contingente ni gastos que muevan el total: 1.000.000 más el 4 por mil. */
const presupuesto: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Dotación",
      partidas: [
        {
          id: "p1",
          concepto: "Pupitre",
          unidad: "unidad",
          valorUnitario: 100_000,
          aplicaIva: false,
          flete: 0,
          cantidad: 10,
          cantidadEstimada: false,
          fuentePrecio: null,
          fuenteCantidad: null,
        },
      ],
    },
  ],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0,
  fuenteContingente: null,
};
const total = calcularPresupuesto(presupuesto).total;

const parametros: Parametros = { codigo: "prueba", nombre: "De prueba", tasaDescuento: 0.1, rpcEstandar: 1, fuente: "Prueba" };

function modelo(cambios: { evaluacion?: Partial<ModeloMga["evaluacion"]>; beneficios?: BeneficioMga[]; costoAnual?: Dato<number> } = {}): ModeloMga {
  const m = modeloCoherente();
  m.evaluacion = { metodo: "costo_beneficio", anioInicio: 2027, horizonteAnios: 3, parametros: "prueba", ...cambios.evaluacion };
  m.preparacion.operacion = { responsable: "Secretaría", descripcion: "", costoAnual: cambios.costoAnual ?? confirmado(100_000) };
  m.preparacion.beneficios = cambios.beneficios ?? [
    {
      id: "b1",
      tipo: "costo_evitado",
      descripcion: "Reposición evitada",
      unidad: "pupitres",
      serie: [2028, 2029, 2030].map((anio) => ({ anio, cantidad: confirmado(10), valorUnitario: confirmado(60_000) })),
    },
  ];
  return m;
}

describe("inversionPorAnio", () => {
  const cronograma = (semanas: number): Cronograma => ({
    actividades: [{ id: "a1", etapa: "ejecucion", nombre: "Entrega", responsable: "Contratista", inicio: 0, semanas, componenteId: "c1", fuente: null }],
  });

  it("sin cronograma, toda la inversión va en el año 0", () => {
    expect(inversionPorAnio(1200, null)).toEqual([1200]);
  });

  it("reparte por partes iguales en los meses del cronograma, doce por año", () => {
    // 16 meses: 12 en el año 0 y 4 en el año 1.
    const anios = inversionPorAnio(1600, cronograma(64));
    expect(anios).toHaveLength(2);
    expect(anios[0]).toBeCloseTo(1200);
    expect(anios[1]).toBeCloseTo(400);
  });
});

describe("indicadores", () => {
  it("valor presente, tasa interna y costo anual equivalente", () => {
    expect(valorPresente([-100, 110], 0.1)).toBeCloseTo(0);
    expect(tasaInterna([-100, 110])).toBeCloseTo(0.1, 6);
    expect(tasaInterna([100, 110])).toBeNull();
    // Una anualidad de 100 en 2 años al 10 % vale 173,55 hoy.
    expect(costoAnualEquivalente(173.553719, 0.1, 2)).toBeCloseTo(100, 4);
    expect(costoAnualEquivalente(200, 0, 2)).toBe(100);
  });
});

describe("evaluarProyecto", () => {
  it("dice qué falta en vez de calcular con huecos", () => {
    const vacio = modeloCoherente();
    const resultado = evaluarProyecto({ modelo: vacio, presupuesto: null, cronograma: null, parametros: null });
    expect(resultado.estado).toBe("incompleta");
    if (resultado.estado !== "incompleta") return;
    expect(resultado.faltan.join(" ")).toContain("método");
    expect(resultado.faltan.join(" ")).toContain("horizonte");
    expect(resultado.faltan.join(" ")).toContain("parámetros");
    expect(resultado.faltan.join(" ")).toContain("presupuesto");
  });

  it("no calcula con parámetros que no están cargados", () => {
    const resultado = evaluarProyecto({ modelo: modelo({ evaluacion: { parametros: "otro" } }), presupuesto, cronograma: null, parametros: null });
    expect(resultado).toEqual({ estado: "incompleta", faltan: ["los parámetros otro, que no están cargados"] });
  });

  it("costo-beneficio: inversión en el año 0, operación y beneficios después", () => {
    const resultado = evaluarProyecto({ modelo: modelo(), presupuesto, cronograma: null, parametros });
    expect(resultado.estado).toBe("calculada");
    if (resultado.estado !== "calculada") return;
    expect(resultado.flujo.map((f) => f.anio)).toEqual([2027, 2028, 2029, 2030]);
    expect(resultado.flujo[0]).toMatchObject({ inversion: total, operacion: 0, beneficios: 0 });
    expect(resultado.flujo[1]).toMatchObject({ inversion: 0, operacion: 100_000, beneficios: 600_000, neto: 500_000 });

    const costos = [total, 100_000, 100_000, 100_000];
    const beneficios = [0, 600_000, 600_000, 600_000];
    const vpc = valorPresente(costos, 0.1);
    const vpb = valorPresente(beneficios, 0.1);
    const i = resultado.indicadores;
    expect(i.vpc).toBeCloseTo(vpc);
    expect(i.vpb).toBeCloseTo(vpb);
    expect(i.vpn).toBeCloseTo(vpb - vpc);
    expect(i.rbc).toBeCloseTo(vpb / vpc);
    expect(valorPresente(resultado.flujo.map((f) => f.neto), i.tir!)).toBeCloseTo(0, 2);
    expect(i.costoPorBeneficiario).toBeCloseTo(vpc / 100);
    expect(resultado.sensibilidad.map((s) => s.nombre)).toHaveLength(3);
    expect(resultado.sensibilidad[0].vpn).toBeCloseTo(vpb - vpc * 1.1);
    expect(resultado.sensibilidad[1].vpn).toBeCloseTo(vpb * 0.9 - vpc);
    expect(resultado.sinRespaldo).toEqual([]);
  });

  it("aplica la razón precio cuenta a todo el flujo", () => {
    const resultado = evaluarProyecto({ modelo: modelo(), presupuesto, cronograma: null, parametros: { ...parametros, rpcEstandar: 0.8 } });
    if (resultado.estado !== "calculada") throw new Error("no calculó");
    expect(resultado.flujo[0].inversion).toBeCloseTo(total * 0.8);
    expect(resultado.flujo[1].beneficios).toBeCloseTo(480_000);
  });

  it("costo-eficiencia no pide beneficios ni año 0, y da el costo por beneficiario", () => {
    const resultado = evaluarProyecto({
      modelo: modelo({ evaluacion: { metodo: "costo_eficiencia", anioInicio: null }, beneficios: [] }),
      presupuesto,
      cronograma: null,
      parametros,
    });
    if (resultado.estado !== "calculada") throw new Error("no calculó");
    expect(resultado.flujo[0].anio).toBeNull();
    expect(resultado.indicadores).toMatchObject({ vpb: null, vpn: null, tir: null, rbc: null });
    expect(resultado.indicadores.costoPorBeneficiario).toBeCloseTo(resultado.indicadores.vpc / 100);
    expect(resultado.sensibilidad.map((s) => s.nombre)).toEqual(["Costos 10 % más altos"]);
  });

  it("costo-beneficio sin beneficios en el horizonte no se calcula, y avisa lo que queda fuera", () => {
    const fuera: BeneficioMga = { id: "b1", tipo: "beneficio", descripcion: "Ahorro", unidad: "", serie: [{ anio: 2040, cantidad: confirmado(1), valorUnitario: confirmado(1) }] };
    const resultado = evaluarProyecto({ modelo: modelo({ beneficios: [fuera] }), presupuesto, cronograma: null, parametros });
    expect(resultado.estado).toBe("incompleta");
    if (resultado.estado === "incompleta") expect(resultado.faltan[0]).toContain("beneficios");
  });

  it("lista los supuestos que entran al flujo sin respaldo", () => {
    const beneficio: BeneficioMga = { id: "b1", tipo: "ingreso", descripcion: "Arriendo", unidad: "meses", serie: [{ anio: 2028, cantidad: sinRespaldo(12), valorUnitario: confirmado(50_000) }] };
    const resultado = evaluarProyecto({ modelo: modelo({ beneficios: [beneficio], costoAnual: sinRespaldo(0) }), presupuesto, cronograma: null, parametros });
    if (resultado.estado !== "calculada") throw new Error("no calculó");
    expect(resultado.sinRespaldo).toEqual(["el costo anual de operación y mantenimiento", "la cantidad de «Arriendo» en 2028"]);
  });

  it("pide un horizonte que alcance para la inversión", () => {
    const cronograma: Cronograma = { actividades: [{ id: "a1", etapa: "ejecucion", nombre: "Obra", responsable: "", inicio: 0, semanas: 4 * 30, componenteId: "c1", fuente: null }] };
    const resultado = evaluarProyecto({ modelo: modelo({ evaluacion: { horizonteAnios: 1 } }), presupuesto, cronograma, parametros });
    expect(resultado).toEqual({ estado: "incompleta", faltan: ["un horizonte de al menos 2 años: la inversión dura 3 años"] });
  });
});

describe("catálogos complementarios MGA", () => {
  const piloto = { ...parametros, tasaDescuento: 0.09, rpcEstandar: null, catalogos, piloto: true };
  const calcular = (fila: number, activo?: number) => evaluarProyecto({
    modelo: modelo({ evaluacion: { clasificaciones: [
      { clave: "partida:p1", fila: 11 },
      { clave: "operacion", fila: 4 },
      { clave: "beneficio:b1", fila },
      ...(activo ? [{ clave: "activo:p1", fila: activo }] : []),
    ] } }),
    presupuesto, cronograma: null, parametros: piloto,
  });

  it("conserva la referencia de las 401 filas y admite los dos beneficios con RPC cero", () => {
    for (const [hoja, cantidad] of [[catalogos.insumos, 21], [catalogos.ingresosYBeneficios, 363], [catalogos.depreciacion, 17]] as const) {
      expect(hoja.registros).toHaveLength(cantidad);
      expect(hoja.registros.every((r, i) => r.fila === i + 3 && r.rpc >= 0)).toBe(true);
    }
    for (const fila of [262, 271]) {
      const r = calcular(fila);
      expect(r.estado === "calculada" && r.indicadores.vpb).toBe(0);
    }
  });

  it("distingue transporte como insumo y beneficio, separa GMF y descuenta al 9 %", () => {
    const r = calcular(355);
    if (r.estado !== "calculada") throw new Error(r.faltan.join());
    expect(r.flujo[0].inversion).toBe(804000);
    expect(r.flujo[1]).toMatchObject({ beneficios: 450000, operacion: 60000, neto: 390000 });
    expect(r.indicadores.vpn).toBeCloseTo(-804000 + 390000 / 1.09 + 390000 / 1.09 ** 2 + 390000 / 1.09 ** 3);
  });

  it("recupera el saldo del vehículo solo al cierre y descuenta el salvamento una vez", () => {
    const r = calcular(355, 19);
    if (r.estado !== "calculada") throw new Error(r.faltan.join());
    expect(r.flujo.map((f) => f.salvamento)).toEqual([0, 0, 0, 284000]);
    expect(r.indicadores.vpn).toBeCloseTo(valorPresente(r.flujo.map((f) => f.neto), 0.09));
  });

  it("no calcula con una fila ajena al catálogo o sin clasificar", () => {
    expect(calcular(900)).toMatchObject({ estado: "incompleta", faltan: ["la clasificación RPC de Reposición evitada"] });
    expect(evaluarProyecto({ modelo: modelo(), presupuesto, cronograma: null, parametros: piloto })).toMatchObject({ estado: "incompleta" });
  });
});
