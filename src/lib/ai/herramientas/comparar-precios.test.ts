import { expect, it } from "vitest";
import { herramientaCompararPrecios } from "./comparar-precios";

const entrada = {
  concepto: "Placa de concreto", unidad: "m²", incluyeIva: false, serie: "ICOCIV" as const,
  referencias: [{ fuente: "Lista de obra", mes: "2025-01", valor: 100000 }],
};
const opciones = { toolCallId: "prueba", messages: [], context: {} };

it("registra la fuente DANE en el chat solo después de una comparación válida", async () => {
  const paginas = new Map<string, string | null>();
  const ejecutar = herramientaCompararPrecios(paginas).execute!;
  expect(await ejecutar({ ...entrada, destino: "2099-12" }, opciones)).toHaveProperty("error");
  expect(paginas.size).toBe(0);
  expect(await ejecutar(entrada, opciones)).toMatchObject({ base: { serie: "ICOCIV" } });
  expect([...paginas.values()]).toEqual(["DANE, ICOCIV"]);
});
