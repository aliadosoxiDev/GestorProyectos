import { describe, expect, it } from "vitest";
import { formatosEnProceso } from "./estados";

const AHORA = Date.parse("2026-12-08T17:00:00Z");
const hace = (minutos: number) => new Date(AHORA - minutos * 60_000);

describe("formatosEnProceso", () => {
  it("cuenta los pendientes y los que se están llenando si avanzaron hace poco", () => {
    expect(formatosEnProceso([{ estado: "llenando", updatedAt: hace(2) }], AHORA)).toBe(true);
    expect(formatosEnProceso([{ estado: "listo", updatedAt: hace(1) }, { estado: "fallido", updatedAt: hace(1) }], AHORA)).toBe(false);
  });

  it("da por caído un llenado que no avanza hace más de 20 minutos", () => {
    expect(formatosEnProceso([{ estado: "pendiente", updatedAt: hace(25) }], AHORA)).toBe(false);
  });
});
