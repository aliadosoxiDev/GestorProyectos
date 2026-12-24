import "server-only";
import { expect, it } from "vitest";
import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { codigoDelTexto, consultarAcuerdoMarco } from "@/lib/ai/herramientas/acuerdos-marco";
import { cotizarSimulador } from "@/lib/ai/herramientas/simulador-acuerdo-marco";
import { calcularPresupuesto } from "../domain/calculo";
import { presupuestoSchema } from "../schemas";
import { cotizarAcuerdoMarco } from "./cotizar-acuerdo-marco";

const partida = (id: string, codigoAcuerdo: string, cantidad: number | null, datos: Partial<PartidaPresupuesto> = {}): PartidaPresupuesto => ({
  id, concepto: `Aula ${id}`, unidad: "Unidad", valorUnitario: 1, aplicaIva: true, flete: 0, cantidad, cantidadEstimada: false, codigoAcuerdo,
  fuentePrecio: { origen: "calculado", referencia: "mediana", fecha: null }, fuenteCantidad: null, ...datos,
});
const presupuesto = (...partidas: PartidaPresupuesto[]): Presupuesto => ({
  componentes: [{ id: "c", nombre: "Dotación", partidas }], gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null,
  porcentajeContingente: 0, fuenteContingente: null,
});
const lugar = (...municipios: string[]) => ({ departamento: "Risaralda", municipios, municipioDeSitio: new Map([["s1", "Pereira"], ["s2", "Apía"]]) });
const partidasDe = (p: Presupuesto) => p.componentes[0].partidas;

it("pone el total del simulador, con un solo proveedor para todo el pedido", () => {
  const r = cotizarAcuerdoMarco(presupuesto(partida("a", "101", 7), partida("b", "102", 16)), lugar("Apía"));
  const [{ cotizaciones }] = cotizarSimulador([{ municipio: "Apía", departamento: "Risaralda", lineas: [{ codigo: "101", cantidad: 7 }, { codigo: "102", cantidad: 16 }] }]);
  expect(calcularPresupuesto(r.presupuesto).costosDirectos).toBeCloseTo(cotizaciones[0].total, 1);
  for (const p of partidasDe(r.presupuesto)) expect(p.fuentePrecio?.referencia).toContain(cotizaciones[0].proveedor);
  expect(r.observaciones).toHaveLength(1);
  // Risaralda es Región 1. La nacional sale más barata y queda dicha, no elegida.
  expect(partidasDe(r.presupuesto)[0].fuentePrecio?.referencia).toContain("Región 1");
  expect(r.observaciones[0]).toMatch(/en Región 1\. .*En Región 8 - Nacional el menor total es/);
  expect(presupuestoSchema.safeParse(r.presupuesto).success).toBe(true);
});

it("con zonas distintas pondera por municipio, y manda el reparto entre sitios", () => {
  const porMunicipio = [{ municipio: "Pereira", cantidad: 3 }, { municipio: "Apía", cantidad: 7 }];
  const total = (cantidades: [number, number]) =>
    cotizarSimulador([
      { municipio: "Pereira", departamento: "Risaralda", lineas: [{ codigo: "101", cantidad: cantidades[0] }] },
      { municipio: "Apía", departamento: "Risaralda", lineas: [{ codigo: "101", cantidad: cantidades[1] }] },
    ])[0].cotizaciones[0].total;
  const a = cotizarAcuerdoMarco(presupuesto(partida("a", "101", 10, { porMunicipio })), lugar("Pereira", "Apía"));
  expect(Math.abs(calcularPresupuesto(a.presupuesto).costosDirectos - total([3, 7]))).toBeLessThan(1);
  const distribucion = [{ sitioId: "s1", cantidad: 9 }, { sitioId: "s2", cantidad: 1 }];
  const b = cotizarAcuerdoMarco(presupuesto(partida("a", "101", 10, { porMunicipio, distribucion })), lugar("Pereira", "Apía"));
  expect(Math.abs(calcularPresupuesto(b.presupuesto).costosDirectos - total([9, 1]))).toBeLessThan(1);
});

it("sin reparto cotiza si todos los municipios son de la misma zona, y si no lo avisa", () => {
  const p = presupuesto(partida("a", "101", 10));
  expect(partidasDe(cotizarAcuerdoMarco(p, lugar("Apía", "Marsella")).presupuesto)[0].valorUnitario).toBeGreaterThan(1);
  for (const municipios of [["Pereira", "Apía"], []]) {
    const r = cotizarAcuerdoMarco(p, lugar(...municipios));
    expect(r.presupuesto).toEqual(p);
    expect(r.observaciones[0]).toContain("falta cuántas unidades");
  }
  // Un reparto que no suma la cantidad, por ejemplo porque el equipo la cambió, no sirve.
  const viejo = presupuesto(partida("a", "101", 10, { porMunicipio: [{ municipio: "Pereira", cantidad: 4 }] }));
  expect(cotizarAcuerdoMarco(viejo, lugar("Pereira", "Apía")).presupuesto).toEqual(viejo);
});

it("no toca los precios del equipo, del expediente ni los que no son del acuerdo", () => {
  const p = presupuesto(
    partida("a", "101", 5, { fuentePrecio: { origen: "equipo", referencia: "Sara", fecha: null } }),
    partida("b", "101", 5, { fuentePrecio: { origen: "expediente", referencia: "Cotización.pdf", fecha: null } }),
    partida("c", "101", 5, { codigoAcuerdo: undefined }),
  );
  expect(cotizarAcuerdoMarco(p, lugar("Apía"))).toEqual({ presupuesto: p, observaciones: [] });
});

it("deja la referencia y avisa si falta la cantidad o el municipio no existe", () => {
  const sin = presupuesto(partida("a", "101", null), partida("b", "102", 1.5));
  expect(cotizarAcuerdoMarco(sin, lugar("Apía"))).toEqual({ presupuesto: sin, observaciones: [expect.stringContaining("cantidad entera")] });
  const mal = presupuesto(partida("a", "101", 2));
  expect(cotizarAcuerdoMarco(mal, lugar("Macondo"))).toEqual({ presupuesto: mal, observaciones: [expect.stringContaining("Macondo")] });
});

it("reconoce el ítem en el texto que lee Hugo", () => {
  const [doc] = consultarAcuerdoMarco({ consulta: "101", municipio: "Pereira" }).documentos;
  expect(codigoDelTexto(doc.paginas[0])).toBe("101");
});
