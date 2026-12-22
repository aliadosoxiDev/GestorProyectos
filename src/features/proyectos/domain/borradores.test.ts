import { expect, it } from "vitest";
import { borradorVencido, DIAS_BORRADOR } from "./borradores";

const DIA = 24 * 60 * 60_000;

it("vence a los días fijados desde la última subida y nunca sin fechas", () => {
  const ahora = 100 * DIA;
  const limite = ahora - DIAS_BORRADOR * DIA;
  expect(borradorVencido([limite], ahora)).toBe(true);
  expect(borradorVencido([limite + 1], ahora)).toBe(false);
  expect(borradorVencido([0, ahora - DIA], ahora)).toBe(false);
  expect(borradorVencido([], ahora)).toBe(false);
});
