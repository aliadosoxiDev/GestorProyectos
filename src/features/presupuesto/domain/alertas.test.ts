import { describe, expect, it } from "vitest";
import type { ActividadCronograma, Cronograma, EquipoCosteado, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { alertasPresupuesto, type DatosAlertas } from "./alertas";

const partida = (datos: Partial<PartidaPresupuesto> = {}): PartidaPresupuesto => ({
  id: "1.1",
  concepto: "Portátil",
  unidad: "Unidad",
  valorUnitario: 1_000_000,
  aplicaIva: false,
  flete: 0,
  cantidad: 100,
  cantidadEstimada: false,
  fuentePrecio: { origen: "expediente", referencia: "Cotización.pdf, fila 3", fecha: null },
  fuenteCantidad: { origen: "expediente", referencia: "Estudio de necesidades.pdf, pág. 4", fecha: null },
  ...datos,
});

const equipo = (meses = 10): EquipoCosteado => ({
  integrantes: [{ id: "1", rol: "Director", perfil: "Ingeniero", dedicacion: 1, valorMensual: 1_000_000, meses, fuente: null }],
  factorMultiplicador: 1.5,
  logisticos: { concepto: "Viajes", valorUnitario: 0, cantidad: 0 },
  porcentajeAdministracion: 0.08,
  porcentajeUtilidad: 0.05,
  fuente: null,
});

const actividad = (datos: Partial<ActividadCronograma>): ActividadCronograma => ({
  id: "4.8",
  etapa: "ejecucion",
  nombre: "Entrega de portátiles",
  responsable: "Proveedor",
  inicio: 20,
  semanas: 8,
  componenteId: "c1",
  fuente: null,
  ...datos,
});

/** Un proyecto en Fiducia completo y coherente: no debe tener alertas. */
const presupuesto: Presupuesto = {
  componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida()] }],
  gerencia: equipo(),
  interventoria: equipo(),
  polizas: { valor: 1_000_000, fuente: null },
  encargoFiduciario: { valorMensual: 1_000_000, meses: 12, fuente: null },
  porcentajeContingente: 0.1,
  fuenteContingente: null,
};

const cronograma: Cronograma = {
  actividades: [
    actividad({ id: "1.1", etapa: "preparacion", nombre: "Contrato de fiducia", inicio: 0, semanas: 4, componenteId: null }),
    actividad({ id: "2.3", etapa: "gerencia", nombre: "Gerencia", inicio: 4, semanas: 44, componenteId: null }),
    actividad({ id: "3.10", etapa: "interventoria", nombre: "Interventoría", inicio: 8, semanas: 40, componenteId: null }),
    actividad({}),
  ],
};

const datos = (cambios: Partial<DatosAlertas> = {}): DatosAlertas => ({
  presupuesto,
  cronograma,
  opcion: "fiducia",
  fase: "factibilidad",
  tipologia: null,
  costoEstimado: "Entre $100 y $150 millones",
  ...cambios,
});

const codigos = (d: DatosAlertas) => alertasPresupuesto(d).map((a) => a.codigo);

describe("alertasPresupuesto", () => {
  it("un presupuesto completo, con soportes y coherente con el cronograma no tiene alertas", () => {
    expect(alertasPresupuesto(datos())).toEqual([]);
  });

  it("marca la partida que repite un costo que el presupuesto ya suma aparte", () => {
    const con = (concepto: string, cambios: Partial<Presupuesto> = {}) =>
      codigos(datos({ presupuesto: { ...presupuesto, ...cambios, componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ concepto })] }] } }));
    for (const concepto of ["GMF 4x1000", "Gravamen a los movimientos financieros", "Comisión fiduciaria", "Interventoría técnica", "Gerencia del proyecto", "Rubro contingente"]) {
      expect(con(concepto), concepto).toEqual(["transversal_duplicado"]);
    }
    for (const concepto of ["Plan de contingencia", "Tablero de 4 x 1000 mm", "Software de gerencia"]) expect(con(concepto), concepto).toEqual([]);
    expect(con("Interventoría técnica", { interventoria: null })).not.toContain("transversal_duplicado");
  });

  it("señala el ítem al que le falta precio o cantidad", () => {
    const sinCifras = { ...presupuesto, componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ valorUnitario: null, cantidad: null })] }] };
    const alertas = alertasPresupuesto(datos({ presupuesto: sinCifras, costoEstimado: null }));
    expect(alertas.filter((a) => a.severidad === "alta").map((a) => [a.codigo, a.partidaId])).toEqual([
      ["sin_precio", "1.1"],
      ["sin_cantidad", "1.1"],
    ]);
  });

  it("en factibilidad pide soporte de lo que calculó Hugo, en prefactibilidad no", () => {
    const calculado = {
      ...presupuesto,
      componentes: [
        {
          id: "c1",
          nombre: "Dotación TIC",
          partidas: [partida({ fuentePrecio: { origen: "calculado", referencia: "https://tienda.example/portatil", fecha: "2026-12-12" }, cantidadEstimada: true })],
        },
      ],
    };
    expect(codigos(datos({ presupuesto: calculado }))).toEqual(["precio_sin_soporte", "cantidad_estimada"]);
    expect(codigos(datos({ presupuesto: calculado, fase: "prefactibilidad" }))).toEqual([]);
  });

  it("el contingente no pasa del 10 % de los costos directos", () => {
    const alertas = alertasPresupuesto(datos({ presupuesto: { ...presupuesto, porcentajeContingente: 0.12 }, costoEstimado: null }));
    expect(alertas).toEqual([expect.objectContaining({ codigo: "contingente_excede", severidad: "alta" })]);
    expect(alertas[0].mensaje).toContain("12 %");
  });

  it("avisa si un precio supera el de Colombia Compra, comparando con IVA", () => {
    const con = (tope: { valorUnitario: number; aplicaIva: boolean }) => {
      const [c, ...otros] = presupuesto.componentes;
      const [p, ...resto] = c.partidas;
      const nueva = { ...p, valorUnitario: 2_000_000, aplicaIva: true, topeAcuerdo: { ...tope, referencia: "Estudio.xlsx" } };
      return alertasPresupuesto(datos({ presupuesto: { ...presupuesto, componentes: [{ ...c, partidas: [nueva, ...resto] }, ...otros] }, costoEstimado: null })).filter((a) => a.codigo === "supera_acuerdo_marco");
    };
    expect(con({ valorUnitario: 2_100_000, aplicaIva: false })).toMatchObject([{ severidad: "alta" }]);
    expect(con({ valorUnitario: 2_000_000, aplicaIva: true })).toEqual([]);
  });

  it("en Fiducia exige gerencia, interventoría y encargo fiduciario", () => {
    const minimo = { ...presupuesto, gerencia: null, interventoria: null, encargoFiduciario: null };
    expect(codigos(datos({ presupuesto: minimo, costoEstimado: null }))).toEqual(["falta_gerencia", "falta_interventoria", "falta_fiducia"]);
  });

  it("en Convenio la gerencia es opcional, pero la fiducia solo va con interventoría", () => {
    const sinGerencia = { ...presupuesto, gerencia: null };
    expect(codigos(datos({ presupuesto: sinGerencia, opcion: "convenio" }))).toEqual([]);
    expect(codigos(datos({ presupuesto: { ...sinGerencia, interventoria: null }, opcion: "convenio" }))).toContain("fiducia_sin_interventoria");
  });

  it("la gerencia y la interventoría se costean con su equipo", () => {
    const sinFactor = { ...presupuesto, gerencia: { ...equipo(), factorMultiplicador: null } };
    expect(codigos(datos({ presupuesto: sinFactor, costoEstimado: null }))).toContain("equipo_incompleto");
  });

  it("avisa si el total se aleja del rango de Ideación más allá del margen", () => {
    expect(codigos(datos({ costoEstimado: "Entre $1.000 y $1.500 millones" }))).toEqual(["fuera_de_rango"]);
    // 20 % por debajo del mínimo todavía está dentro.
    expect(codigos(datos({ costoEstimado: "Entre $160 y $200 millones" }))).toEqual([]);
    expect(codigos(datos({ costoEstimado: "Sin base" }))).toEqual([]);
  });

  it("cada componente tiene actividades en el cronograma y cada actividad apunta a uno que existe", () => {
    const otro = { ...presupuesto, componentes: [...presupuesto.componentes, { id: "c2", nombre: "Formación docente", partidas: [partida({ id: "2.1" })] }] };
    const huerfana = { actividades: [...cronograma.actividades, actividad({ id: "4.9", componenteId: "c9" })] };
    const alertas = alertasPresupuesto(datos({ presupuesto: otro, cronograma: huerfana, costoEstimado: null }));
    expect(alertas.map((a) => [a.codigo, a.componenteId ?? a.actividadId])).toEqual([
      ["componente_sin_actividad", "c2"],
      ["actividad_sin_componente", "4.9"],
    ]);
  });

  it("sin cronograma, lo pide", () => {
    expect(codigos(datos({ cronograma: null }))).toEqual(["sin_cronograma"]);
    expect(codigos(datos({ cronograma: { actividades: [] } }))).toEqual(["sin_cronograma"]);
  });

  it("avisa si el equipo o la fiducia se pagan por más meses de los que dura su tramo", () => {
    const largo = { ...presupuesto, gerencia: equipo(13), encargoFiduciario: { valorMensual: 1_000_000, meses: 14, fuente: null } };
    expect(codigos(datos({ presupuesto: largo, costoEstimado: null }))).toEqual(["equipo_excede_cronograma", "fiducia_excede_cronograma"]);
  });

  it("avisa si el cronograma pasa del mes 15 de la plantilla", () => {
    const largo = { actividades: [...cronograma.actividades, actividad({ id: "5.1", etapa: "cierre", inicio: 60, semanas: 8, componenteId: null })] };
    expect(codigos(datos({ cronograma: largo }))).toEqual(["cronograma_excede_plantilla"]);
  });

  it("los mensajes se pueden mostrar tal cual", () => {
    const todo = alertasPresupuesto(
      datos({ presupuesto: { ...presupuesto, gerencia: null, porcentajeContingente: 0.2 }, cronograma: null, costoEstimado: "Entre $1.000 y $1.500 millones" }),
    );
    for (const a of todo) expect(a.mensaje).not.toMatch(/[—–;·]/);
  });
});

it("avisa de ceros y precios distintos sin mezclar unidades o tratamientos de IVA", () => {
  const partidas = [
    partida(), partida({ id: "2", concepto: " portátil ", valorUnitario: 900000 }),
    partida({ id: "3", valorUnitario: 400, unidad: "Caja" }),
    partida({ id: "4", valorUnitario: 500, aplicaIva: true }),
    partida({ id: "5", cantidad: 0, valorUnitario: 0 }),
  ];
  const salida = alertasPresupuesto(datos({ presupuesto: { ...presupuesto, componentes: [{ id: "c1", nombre: "Equipos", partidas }] } }));
  expect(salida.filter((a) => a.codigo === "cifra_en_cero")).toHaveLength(1);
  const distintas = salida.filter((a) => a.codigo === "precio_distinto");
  expect(distintas).toHaveLength(1);
  expect(distintas[0].mensaje).toContain("900.000");
});

it("pide cotizar los honorarios que buscó Hugo, salvo en mobiliario escolar", () => {
  const gerencia = equipo();
  gerencia.integrantes[0].fuente = { origen: "calculado", referencia: "https://www.datos.gov.co", fecha: null };
  const conHonorarios = { ...presupuesto, gerencia };
  expect(codigos(datos({ presupuesto: conHonorarios, tipologia: "educacion_computo_tic" }))).toContain("honorarios_sin_cotizacion");
  expect(codigos(datos({ presupuesto: conHonorarios, tipologia: null }))).toContain("honorarios_sin_cotizacion");
  expect(codigos(datos({ presupuesto: conHonorarios, tipologia: "educacion_mobiliario_menaje" }))).toEqual([]);
});
