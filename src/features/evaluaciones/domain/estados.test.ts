import { describe, expect, it } from "vitest";
import { evaluacionVencida } from "./estados";

describe("estados de la evaluación", () => {
  it("solo vence una en proceso que no avanza hace más de una hora", () => {
    const ahora = new Date("2026-12-25T12:00:00Z");
    const hace = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000);
    expect(evaluacionVencida({ estado: "en_curso", updatedAt: hace(61) }, ahora)).toBe(true);
    expect(evaluacionVencida({ estado: "en_curso", updatedAt: hace(59) }, ahora)).toBe(false);
    expect(evaluacionVencida({ estado: "aprobada", updatedAt: hace(500) }, ahora)).toBe(false);
  });
});
