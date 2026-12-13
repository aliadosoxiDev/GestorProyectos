import { describe, expect, it } from "vitest";
import type { EquipoCosteado, FuenteCifra, IntegranteEquipo, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { conservarEdicionesDelEquipo } from "./conservar-ediciones";

const hugo: FuenteCifra = { origen: "calculado", referencia: "https://tienda.example", fecha: "2026-12-01" };
const cotizacion: FuenteCifra = { origen: "expediente", referencia: "Cotización.pdf", fecha: null };
const paula: FuenteCifra = { origen: "equipo", referencia: "paula@aliadosoxi.example", fecha: "2026-12-05" };

const partida = (datos: Partial<PartidaPresupuesto>): PartidaPresupuesto => ({
  id: "1.1",
  concepto: "Portátil",
  unidad: "Unidad",
  valorUnitario: 1000,
  aplicaIva: true,
  flete: 0,
  cantidad: 10,
  cantidadEstimada: true,
  fuentePrecio: hugo,
  fuenteCantidad: hugo,
  ...datos,
});

const integrante = (datos: Partial<IntegranteEquipo>): IntegranteEquipo => ({
  id: "1",
  rol: "Director",
  perfil: "",
  dedicacion: 1,
  valorMensual: 1000,
  meses: 10,
  fuente: hugo,
  ...datos,
});

const equipo = (datos: Partial<EquipoCosteado>): EquipoCosteado => ({
  integrantes: [integrante({})],
  factorMultiplicador: 1.5,
  logisticos: { concepto: "Viajes", valorUnitario: 100, cantidad: 2 },
  porcentajeAdministracion: 0.08,
  porcentajeUtilidad: null,
  fuente: hugo,
  ...datos,
});

const presupuesto = (datos: Partial<Presupuesto>): Presupuesto => ({
  componentes: [],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0.1,
  fuenteContingente: null,
  ...datos,
});

describe("conservarEdicionesDelEquipo", () => {
  it("sin ediciones del equipo, queda lo nuevo de Hugo", () => {
    const anterior = presupuesto({ componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({})] }] });
    const nuevo = presupuesto({ componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ valorUnitario: 900, fuentePrecio: cotizacion })] }] });
    expect(conservarEdicionesDelEquipo(anterior, nuevo)).toEqual(nuevo);
  });

  it("el precio que puso el equipo se queda y la cantidad nueva de Hugo entra", () => {
    const anterior = presupuesto({ componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ valorUnitario: 1200, aplicaIva: false, fuentePrecio: paula })] }] });
    const nuevo = presupuesto({
      componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ valorUnitario: 900, cantidad: 25, cantidadEstimada: false, fuentePrecio: cotizacion, fuenteCantidad: cotizacion })] }],
    });
    const [item] = conservarEdicionesDelEquipo(anterior, nuevo).componentes[0].partidas;
    expect(item).toMatchObject({ valorUnitario: 1200, aplicaIva: false, fuentePrecio: paula, cantidad: 25, cantidadEstimada: false, fuenteCantidad: cotizacion });
  });

  it("un ítem del equipo que Hugo ya no propone vuelve a su componente, o con su componente si tampoco está", () => {
    const delEquipo = partida({ id: "1.2", concepto: "Regletas", fuenteCantidad: paula });
    const deOtro = partida({ id: "9.1", concepto: "Señalética", fuentePrecio: paula });
    const anterior = presupuesto({
      componentes: [
        { id: "c1", nombre: "Dotación", partidas: [partida({}), delEquipo] },
        { id: "c9", nombre: "Señalización", partidas: [deOtro] },
      ],
    });
    const nuevo = presupuesto({ componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ valorUnitario: 900 })] }] });
    const r = conservarEdicionesDelEquipo(anterior, nuevo);
    expect(r.componentes.map((c) => [c.id, c.partidas.map((p) => p.id)])).toEqual([
      ["c1", ["1.1", "1.2"]],
      ["c9", ["9.1"]],
    ]);
    // No muta lo que llegó.
    expect(nuevo.componentes[0].partidas).toHaveLength(1);
  });

  it("quitar un ítem no borra el del mismo nombre que el equipo corrigió, ni el de otro componente", () => {
    const anterior = presupuesto({
      componentes: [
        { id: "c1", nombre: "Dotación", partidas: [partida({ id: "p1", concepto: "Portátil" })] },
        { id: "c2", nombre: "Obra", partidas: [partida({ id: "t2", concepto: "Transporte", valorUnitario: 50, fuentePrecio: paula })] },
        { id: "c3", nombre: "Capacitación", partidas: [partida({ id: "t3", concepto: "Transporte" })] },
      ],
      quitadas: [{ id: "t1", concepto: "Transporte", componenteId: "c1" }],
    });
    // Hugo vuelve a proponer el transporte en los tres componentes, con ids nuevos donde no lo reconoce.
    const nuevo = presupuesto({
      componentes: [
        { id: "c1", nombre: "Dotación", partidas: [partida({ id: "p1", concepto: "Portátil" }), partida({ id: "nuevo", concepto: "transporte" })] },
        { id: "c2", nombre: "Obra", partidas: [partida({ id: "t2", concepto: "Transporte" })] },
        { id: "c3", nombre: "Capacitación", partidas: [partida({ id: "t3", concepto: "Transporte" })] },
      ],
    });
    const r = conservarEdicionesDelEquipo(anterior, nuevo);
    expect(r.componentes.map((c) => c.partidas.map((p) => p.id))).toEqual([["p1"], ["t2"], ["t3"]]);
    expect(r.componentes[1].partidas[0]).toMatchObject({ valorUnitario: 50, fuentePrecio: paula });
  });

  it("una quitada sin componente, de antes de guardarlo, se reconoce por concepto en cualquiera", () => {
    const anterior = presupuesto({ componentes: [], quitadas: [{ id: "t1", concepto: "Transporte" }] });
    const nuevo = presupuesto({ componentes: [{ id: "c2", nombre: "Obra", partidas: [partida({ id: "t2", concepto: "Transporte" })] }] });
    expect(conservarEdicionesDelEquipo(anterior, nuevo).componentes[0].partidas).toEqual([]);
  });

  it("en gerencia e interventoría conserva a las personas y los porcentajes que tocó el equipo", () => {
    const anterior = presupuesto({
      gerencia: equipo({ integrantes: [integrante({ valorMensual: 9000, fuente: paula }), integrante({ id: "2", rol: "Abogado" })] }),
      interventoria: equipo({ factorMultiplicador: 2.1, porcentajeAdministracion: 0.1, fuente: paula }),
    });
    const nuevo = presupuesto({
      gerencia: equipo({ integrantes: [integrante({ valorMensual: 5000 }), integrante({ id: "3", rol: "Financiero" })] }),
      interventoria: equipo({ factorMultiplicador: 1.9 }),
    });
    const r = conservarEdicionesDelEquipo(anterior, nuevo);
    expect(r.gerencia!.integrantes.map((i) => [i.id, i.valorMensual])).toEqual([
      ["1", 9000],
      ["3", 1000],
    ]);
    expect(r.interventoria).toMatchObject({ factorMultiplicador: 2.1, porcentajeAdministracion: 0.1, fuente: paula });
  });

  it("si Hugo quita un equipo o una póliza que el equipo trabajó, se queda el anterior", () => {
    const gerencia = equipo({ integrantes: [integrante({ fuente: paula })] });
    const polizas = { valor: 5000, fuente: paula };
    const r = conservarEdicionesDelEquipo(presupuesto({ gerencia, polizas }), presupuesto({ polizas: { valor: 100, fuente: hugo } }));
    expect(r.gerencia).toEqual(gerencia);
    expect(r.polizas).toEqual(polizas);
  });

  it("el contingente que fijó el equipo se queda, y el de Hugo se reemplaza", () => {
    const delEquipo = presupuesto({ porcentajeContingente: 0.05, fuenteContingente: paula });
    const nuevo = presupuesto({ porcentajeContingente: 0.1, fuenteContingente: hugo });
    expect(conservarEdicionesDelEquipo(delEquipo, nuevo)).toMatchObject({ porcentajeContingente: 0.05, fuenteContingente: paula });
    expect(conservarEdicionesDelEquipo(presupuesto({ porcentajeContingente: 0.08, fuenteContingente: hugo }), nuevo)).toEqual(nuevo);
  });
});
