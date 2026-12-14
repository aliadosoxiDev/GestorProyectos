import "server-only";
import { expect, it } from "vitest";
import { referenciasMercado } from "./referencias-mercado";

const item = { id: "1", nombre: "Mobiliario", tipo: "partida" as const, grupo: "Dotación", detalle: "unidad" };
const precio = { id: "1", valor: 100000, fecha: "2025-01", incluyeIva: true, url: "https://a.co", evidencia: "E-1" };

it("compara ofertas leídas sin duplicar la fuente por página ni mezclar IVA", () => {
  const salida = referenciasMercado([item], [
    precio, { ...precio, url: "https://a.co/#page=3" }, { ...precio, url: "https://b.co", valor: 120000 },
    { ...precio, url: "https://c.co", incluyeIva: false }, { ...precio, url: "https://d.co", evidencia: null },
  ]);
  expect(salida.precios).toEqual([precio]);
  expect(salida.observaciones[0]).toContain("110.000");
  expect(salida.observaciones[0]).toContain("2 referencias");
});

it("separa la estimación por índice del precio de la fuente", () => {
  const salida = referenciasMercado([item], [{ ...precio, serie: "IPC" }]);
  expect(salida.precios[0].valor).toBe(100000);
  expect(salida.observaciones[0]).toContain("IPC del DANE");
});

it("evita comparar periodos diferentes sin una serie común", () => {
  const salida = referenciasMercado([item], [precio, { ...precio, url: "https://b.co", fecha: "2024-06" }]);
  expect(salida.observaciones[0]).toContain("Revisa las fechas");
});
