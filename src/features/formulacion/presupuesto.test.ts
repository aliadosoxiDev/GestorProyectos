import { describe, expect, it } from "vitest";
import type { BloqueDocumento } from "@/db/schema";
import { cronogramaCompleto, partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { pesos } from "@/features/presupuesto/domain/pesos";
import { revisarFuentes } from "./domain/fuentes";
import { FUENTE_ESTRUCTURACION, tablaCronograma, tablasPresupuesto } from "./presupuesto";

type Tabla = Extract<BloqueDocumento, { tipo: "tabla" }>;

const calculado = calcularPresupuesto(presupuestoCompleto);

describe("tablasPresupuesto", () => {
  it("con obra pone el AIU antes del total de costos directos, y las filas suman", () => {
    const conObra = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Obra", partidas: [partida({ aplicaIva: false, llevaAiu: true, valorUnitario: 1_000_000, cantidad: 1 })] }],
      aiu: { administracion: 0.2, imprevistos: 0.02, utilidad: 0.05, fuente: null },
    };
    const [componentes] = tablasPresupuesto(conObra) as Tabla[];
    expect(componentes.filas.map((f) => f[1])).toEqual([pesos(1_000_000), pesos(279_500), `**${pesos(1_279_500)}**`]);
  });

  it("pone los componentes y la estructura de costos con las cifras del cálculo", () => {
    const [componentes, estructura] = tablasPresupuesto(presupuestoCompleto) as Tabla[];
    expect(componentes.filas[0]).toEqual(["Dotación TIC", pesos(calculado.componentes[0].subtotal), expect.stringMatching(/ %$/)]);
    expect(componentes.filas.at(-1)).toEqual([
      "**Total costos directos**",
      `**${pesos(calculado.costosDirectos)}**`,
      expect.stringMatching(/^\*\*.+ %\*\*$/),
    ]);
    expect(estructura.filas.map((f) => f[0])).toEqual([
      "Costos directos",
      "Gerencia del proyecto",
      "Interventoría",
      "Pólizas",
      "Encargo fiduciario",
      "Rubro contingente (5 % de los costos directos)",
      "Gastos financieros (0,4 % del subtotal)",
      "**Valor total del proyecto**",
    ]);
    expect(estructura.filas.at(-1)![1]).toBe(`**${pesos(calculado.total)}**`);
    expect(estructura.filas.at(-1)![2]).toBe("**100 %**");
  });

  it("deja por confirmar lo que no tiene cifras y el total, que sin ellas no es cierto", () => {
    const incompleto = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Dotación TIC", partidas: [partida({ valorUnitario: null })] }, presupuestoCompleto.componentes[1]],
    };
    const [componentes, estructura] = tablasPresupuesto(incompleto) as Tabla[];
    expect(componentes.filas[0].slice(1)).toEqual(["Por confirmar", "Por confirmar"]);
    // El otro componente sí tiene valor, pero su participación depende del total.
    expect(componentes.filas[1][1]).toBe(pesos(15_000_000));
    expect(componentes.filas[1][2]).toBe("Por confirmar");
    expect(estructura.filas.at(-1)!.slice(1)).toEqual(["**Por confirmar**", "**Por confirmar**"]);
  });

  it("una gerencia sin costear queda por confirmar, aunque los ítems estén completos", () => {
    const gerencia = { ...presupuestoCompleto.gerencia!, factorMultiplicador: null };
    const [componentes, estructura] = tablasPresupuesto({ ...presupuestoCompleto, gerencia }) as Tabla[];
    expect(componentes.filas[0][1]).toBe(pesos(calculado.componentes[0].subtotal));
    expect(estructura.filas.find((f) => f[0] === "Gerencia del proyecto")).toEqual(["Gerencia del proyecto", "Por confirmar", "Por confirmar"]);
    expect(estructura.filas.at(-1)![1]).toBe("**Por confirmar**");
  });

  it("su fuente pasa la revisión de fuentes del documento", () => {
    const documento = {
      nombreCorto: "",
      duracionMeses: 10,
      arbolProblemas: null,
      arbolObjetivos: null,
      vacios: [],
      capitulos: [{ id: "presupuesto", bloques: [...tablasPresupuesto(presupuestoCompleto), tablaCronograma(cronogramaCompleto)!], apartados: [] }],
    };
    expect(revisarFuentes(documento, [])).toEqual([]);
  });
});

describe("tablaCronograma", () => {
  it("lista las actividades por etapa y cierra con la duración del proyecto", () => {
    const tabla = tablaCronograma(cronogramaCompleto) as Tabla;
    expect(tabla.filas.map((f) => f[1])).toEqual([
      "Contrato de fiducia",
      "Gerencia",
      "Interventoría",
      "Entrega de portátiles",
      "Talleres",
      "Liquidación",
      "**Duración del proyecto**",
    ]);
    expect(tabla.filas[0]).toEqual(["Preparación", "Contrato de fiducia", "Contribuyente", "Mes 0", "3 semanas"]);
    expect(tabla.filas[3].slice(3)).toEqual(["Mes 3 a 4", "2 meses"]);
    expect(tabla.filas.at(-1)).toEqual(["**Total**", "**Duración del proyecto**", "", "**Mes 0 a 9**", "**10 meses**"]);
    expect(tabla.fuente).toBe(FUENTE_ESTRUCTURACION);
    expect(tablaCronograma({ actividades: [] })).toBeNull();
  });
});
