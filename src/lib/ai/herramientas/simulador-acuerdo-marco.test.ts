import { expect, it } from "vitest";
import { cotizarSimulador } from "./simulador-acuerdo-marco";

const aulas = (municipio: string, departamento = "Risaralda") => ({ municipio, departamento, lineas: [{ codigo: "101", cantidad: 7 }, { codigo: "102", cantidad: 16 }] });

it("elige el proveedor de menor total en cada región, con la del departamento primero aunque cueste más", () => {
  const [{ segmento, cotizaciones }] = cotizarSimulador([aulas("Apía"), aulas("Santa Rosa de Cabal")]);
  expect(segmento).toBe("1. Mobiliario Escolar");
  expect(cotizaciones.map((c) => c.region)).toEqual(["Región 1", "Región 8 - Nacional"]);
  expect(cotizaciones[0].total).toBeGreaterThan(cotizaciones[1].total);
  for (const c of cotizaciones) {
    expect(c.proveedores[0]).toEqual({ nombre: c.proveedor, total: c.total });
    expect(c.proveedores.map((p) => p.total)).toEqual(c.proveedores.map((p) => p.total).sort((a, b) => a - b));
    expect(c.entregas.map((e) => e.zona)).toEqual([2, 1]);
    expect(c.iva).toBeCloseTo(c.subtotal * 0.19, 1);
  }
});

it("carga los gravámenes dividiendo, no sumando", () => {
  const [sin] = cotizarSimulador([aulas("Apía")])[0].cotizaciones;
  const [con] = cotizarSimulador([aulas("Apía")], 0.05)[0].cotizaciones;
  expect(con.entregas[0].lineas[0].precioMaximo).toBeCloseTo(sin.entregas[0].lineas[0].precio / 0.95, 2);
});

it("cotiza cada segmento aparte y suma las líneas repetidas", () => {
  const resultados = cotizarSimulador([{ municipio: "Pereira", lineas: [{ codigo: "101", cantidad: 1 }, { codigo: "101", cantidad: 2 }, { codigo: "466", cantidad: 10 }] }]);
  expect(resultados.map((r) => r.segmento[0])).toEqual(["1", "4"]);
  expect(resultados[0].cotizaciones[0].entregas[0].lineas).toMatchObject([{ codigo: "101", cantidad: 3 }]);
});

it("con municipios de regiones distintas solo queda la nacional", () => {
  const [{ cotizaciones, sinOferta }] = cotizarSimulador([aulas("Apía"), aulas("Mocoa", "Putumayo")]);
  expect([...cotizaciones, ...sinOferta].map((c) => c.region)).toEqual(["Región 8 - Nacional"]);
});

it("rechaza códigos y cantidades que el simulador no acepta", () => {
  expect(() => cotizarSimulador([{ municipio: "Apía", lineas: [{ codigo: "999", cantidad: 1 }] }])).toThrow(/999/);
  expect(() => cotizarSimulador([{ municipio: "Apía", lineas: [{ codigo: "101", cantidad: 1.5 }] }])).toThrow(/entero/);
  expect(() => cotizarSimulador([aulas("Apía")], 1)).toThrow(/fracción/);
});

it("da el mismo resultado que la macro en Excel", () => {
  // Cotización que el equipo generó en Excel con la versión 15: 11 municipios, Región 1 y 8,5 % de gravámenes.
  const pedido: [string, string, number][] = [
    ["Apía", "160", 5], ["Belén de Umbría", "160", 11], ["Guática", "160", 6], ["La Celia", "160", 3], ["La Virginia", "152", 1], ["Marsella", "160", 5],
    ["Mistrató", "160", 2], ["Pueblo Rico", "160", 11], ["Quinchía", "152", 8], ["Santa Rosa de Cabal", "160", 11], ["Santuario", "160", 3],
  ];
  const [{ cotizaciones }] = cotizarSimulador(pedido.map(([municipio, codigo, cantidad]) => ({ municipio, departamento: "Risaralda", lineas: [{ codigo, cantidad }] })), 0.085);
  expect(cotizaciones.find((c) => c.region === "Región 1")).toMatchObject({ subtotal: 117_816_208.69, iva: 22_385_079.65, total: 140_201_288.34 });
});
