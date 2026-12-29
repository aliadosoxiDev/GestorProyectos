import { expect, it } from "vitest";
import type { ActivoAlcance } from "@/db/schema";
import { cotejarPedido } from "./cotejar-pedido";

const sede = (codigo: string, municipio: string, cantidad: number | null, porConfirmar = false): ActivoAlcance => ({
  codigo, nombre: `Sede ${codigo}`, municipio, grupo: null, concepto: null, soporte: null,
  componentes: [{ nombre: "Muebles de carga", cantidad, ...(porConfirmar && { porConfirmar: true as const }) }],
});
const activos = [sede("1", "Apía", 2), sede("2", "Apía", 3), sede("3", "Mistrató", 4)];
const entrega = (municipio: string, cantidad: number) => ({ municipio, items: [{ codigo: "101", cantidad }] });

it("acepta las cantidades del alcance, por municipio o por sede", () => {
  expect(cotejarPedido([entrega("APIA", 5), entrega("Mistrató", 4)], activos, true)).toEqual({ avisos: [] });
  expect(cotejarPedido([entrega("Apía", 2), entrega("Apía", 3), entrega("Mistrató", 4)], activos, true)).toEqual({ avisos: [] });
});

it("rechaza una cantidad que no es la del alcance y dice cuál es", () => {
  expect(cotejarPedido([entrega("Apía", 6)], activos, true)).toEqual({ error: expect.stringContaining("Apía: Muebles de carga 5") });
});

it("no da por ciertas las cantidades vacías o por confirmar", () => {
  expect(cotejarPedido([entrega("Apía", 2)], [sede("1", "Apía", 2), sede("2", "Apía", null)], true)).toEqual({ error: expect.stringContaining("1 sedes sin cantidad") });
  expect(cotejarPedido([entrega("Apía", 2)], [sede("1", "Apía", 2, true)], true)).toEqual({ error: expect.stringContaining("1 por confirmar") });
});

it("avisa si la cotización deja municipios por fuera", () => {
  expect(cotejarPedido([entrega("Apía", 5)], activos, true)).toEqual({ avisos: [expect.stringContaining("Mistrató")] });
});

it("un municipio fuera del alcance solo detiene la cuenta si se dijo que salía de ahí", () => {
  expect(cotejarPedido([entrega("Balboa", 5)], activos, true)).toEqual({ error: expect.stringContaining("Balboa") });
  expect(cotejarPedido([entrega("Balboa", 5)], activos, false)).toEqual({ avisos: [expect.stringContaining("Balboa")] });
});

it("sin alcance, las cantidades del equipo se cotizan sin avisos", () => {
  expect(cotejarPedido([entrega("Apía", 5)], [], false)).toEqual({ avisos: [] });
  expect(cotejarPedido([entrega("Apía", 5)], [], true)).toEqual({ error: expect.stringContaining("no tiene sedes") });
});
