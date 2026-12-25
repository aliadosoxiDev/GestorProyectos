import { describe, expect, it } from "vitest";
import { leyendo } from "./lectura";

describe("lectura de un proyecto de ejemplo", () => {
  const ahora = new Date("2026-12-25T12:00:00Z");
  const hace = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000);

  it("sigue en curso mientras Inngest la puede estar corriendo", () => {
    expect(leyendo({ estado: "en_curso", createdAt: hace(20) }, ahora)).toBe(true);
    expect(leyendo({ estado: "en_curso", createdAt: hace(31) }, ahora)).toBe(false);
    expect(leyendo({ estado: "pendiente", createdAt: hace(1) }, ahora)).toBe(false);
  });
});
