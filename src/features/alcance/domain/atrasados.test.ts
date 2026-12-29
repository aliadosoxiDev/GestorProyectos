import { expect, it } from "vitest";
import type { DiferenciaAlcance } from "@/db/schema";
import { atrasadosPorAlcance, cambiaCobertura, cambiosDesde } from "./atrasados";

const nada: DiferenciaAlcance = { entran: [], salen: [], cambian: [], municipios: null };
const activo = { codigo: "1", nombre: "Uno", municipio: "Apía" };
const cambia = (campo: string): DiferenciaAlcance => ({ ...nada, cambian: [{ ...activo, campos: [{ campo, antes: "a", despues: "b" }], queda: { ...activo, grupo: null, componentes: [], concepto: null, soporte: null } }] });
const sale: DiferenciaAlcance = { ...nada, salen: [activo] };
const dia = (d: number) => new Date(Date.UTC(2026, 11, d));

it("el concepto de una visita no deja atrás la idea ni el presupuesto, una cantidad sí", () => {
  expect(cambiaCobertura(cambia("Concepto"))).toBe(false);
  expect(cambiaCobertura(cambia("Portátiles"))).toBe(true);
  expect(cambiaCobertura(sale)).toBe(true);
});

it("queda atrás lo hecho antes del último cambio, hasta que alguien lo revise", () => {
  const cambios = [{ diferencia: sale, resueltoEn: dia(20) }, { diferencia: cambia("Concepto"), resueltoEn: dia(28) }];
  const hechos = { idea: dia(10), presupuesto: dia(21), mga: null };
  expect(atrasadosPorAlcance(hechos, cambios, {})).toEqual([{ pieza: "idea", hechoEn: dia(10), cambioEn: dia(20) }]);
  const revisada = { idea: { en: dia(22).toISOString(), por: "Sara" } };
  expect(atrasadosPorAlcance(hechos, cambios, revisada)).toEqual([]);
  // Otro cambio vuelve a pedir la revisión.
  expect(atrasadosPorAlcance(hechos, [...cambios, { diferencia: sale, resueltoEn: dia(29) }], revisada).map((a) => a.pieza)).toEqual(["idea", "presupuesto"]);
});

it("lista solo los cambios de cobertura confirmados después de una fecha", () => {
  const cambio = (id: string, d: number, diferencia = sale, estado: "confirmado" | "pendiente" = "confirmado") => ({ id, estado, diferencia, resueltoEn: estado === "pendiente" ? null : dia(d) });
  const cambios = [cambio("visita", 25, cambia("Concepto")), cambio("sin confirmar", 24, sale, "pendiente"), cambio("nuevo", 22), cambio("viejo", 8)];
  expect(cambiosDesde(cambios, dia(10)).map((c) => c.id)).toEqual(["nuevo"]);
});
