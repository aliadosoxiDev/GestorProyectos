import { describe, expect, it } from "vitest";
import type { NumeralCertificado, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { sinTablaDePrecios, tablaDePrecios, valoresPorLlenar } from "./precios";

const partida = (cambios: Partial<PartidaPresupuesto>) =>
  ({ id: "p", concepto: "Portátil", unidad: "unidad", cantidad: 2, valorUnitario: 1_000, aplicaIva: false, flete: 0, fuentePrecio: { origen: "expediente", referencia: "Acuerdo Marco.", fecha: null }, fuenteCantidad: null, ...cambios }) as PartidaPresupuesto;
const presupuesto = (...partidas: PartidaPresupuesto[]): Presupuesto => ({
  componentes: [{ id: "c", nombre: "Dotación", partidas }],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0.1,
  fuenteContingente: null,
});
const cifras = (t: { filas: string[][] }) => t.filas.map((f) => f[2].replace(/[^\d[\]]/g, ""));

describe("tabla de precios", () => {
  it("usa los valores del presupuesto y cuadra con el total", () => {
    const { tabla } = tablaDePrecios(presupuesto(partida({})));
    expect(tabla.filas[0].slice(0, 2)).toEqual(["Dotación", "Acuerdo Marco"]);
    expect(cifras(tabla)).toEqual(["2000", "209", "2209"]);
  });

  it("deja por llenar lo incompleto y pide referencia para lo que estimó Hugo", () => {
    const { tabla } = tablaDePrecios(presupuesto(partida({ valorUnitario: null }), partida({ fuentePrecio: { origen: "estimado", referencia: "web", fecha: null } })));
    expect(tabla.filas[0][1]).toBe("Acuerdo Marco, [acuerdo marco o cotizaciones]");
    expect(cifras(tabla)).toEqual(["[]", "[]", "[]"]);
  });

  it("sin presupuesto quita los valores del modelo y agrega el total", () => {
    const n: NumeralCertificado = { titulo: "1. Precios", parrafos: [], notas: [], vinetas: [], tabla: { columnas: ["Componente", "Referencia de precio", "Valor"], filas: [["Conectividad", "Acuerdo Marco IV", "$13.197.415.200"]] } };
    expect(valoresPorLlenar([n])[0].tabla?.filas).toEqual([["Conectividad", "Acuerdo Marco IV", "[$ ]"], ["Total", "", "[$ ]"]]);
  });

  it("quita los valores aunque la columna se llame de otra forma, sin tocar las referencias", () => {
    const n: NumeralCertificado = { titulo: "1. Precios", parrafos: [], notas: [], vinetas: [], tabla: { columnas: ["Componente", "Referencia de precio", "Costo", "Oferta"], filas: [["Pupitres", "Acuerdo Marco 2024", "999", "$ 1.500.000"]] } };
    expect(valoresPorLlenar([n])[0].tabla?.filas[0]).toEqual(["Pupitres", "Acuerdo Marco 2024", "[$ ]", "[$ ]"]);
  });

  it("encuentra el certificado que trae sedes en vez de precios", () => {
    const con = (columna: string, celda = "Conectividad") => ({ numerales: [{ titulo: "1. Precios", parrafos: [], notas: [], vinetas: [], tabla: { columnas: [columna], filas: [[celda]] } }] });
    expect(sinTablaDePrecios(con("Municipio"))).toHaveLength(1);
    expect(sinTablaDePrecios(con("Componente"))).toEqual([]);
    expect(sinTablaDePrecios(con("Componente", "[ ]"))).toHaveLength(1);
  });
});
