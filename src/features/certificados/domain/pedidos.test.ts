import { expect, it } from "vitest";
import { tipoCertificado } from "./catalogo";
import { indicacionesDe } from "./pedidos";

const alcalde = tipoCertificado("alcalde")!;
const pedido = (ambito: string, indicaciones: string | null) => ({ ambito, motivo: null, indicaciones });

it("dice de qué municipio es cada cambio cuando no todos piden lo mismo", () => {
  const textos = indicacionesDe(alcalde, [pedido("Apía", "Firma el encargado"), pedido("Balboa", null)]);
  expect(textos).toHaveLength(1);
  expect(textos[0]).toContain("solo para Certificado del alcalde de Apía");
});

it("pone una sola vez lo que es igual para todos", () => {
  expect(indicacionesDe(alcalde, [pedido("Apía", "Usa el decreto 12"), pedido("Balboa", "Usa el decreto 12")])).toHaveLength(1);
  expect(indicacionesDe(alcalde, [pedido("Apía", null)])).toEqual([]);
});
