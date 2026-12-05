import { describe, expect, it } from "vitest";
import { formatoDiaCorto, formatoFechaCorta, formatoTamano } from "./formato";

describe("formatoTamano", () => {
  it("muestra KB redondeando hacia arriba hasta 1 MB", () => {
    expect(formatoTamano(1)).toBe("1 KB");
    expect(formatoTamano(1024 * 1024)).toBe("1024 KB");
  });

  it("muestra MB con un decimal por encima de 1 MB", () => {
    expect(formatoTamano(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("formatoFechaCorta", () => {
  it("usa la hora de Colombia aunque en UTC ya sea otro día", () => {
    expect(formatoFechaCorta("2026-12-02T14:19:19.918Z")).toBe("2 dic");
    expect(formatoFechaCorta("2027-01-01T03:00:00Z")).toBe("31 dic");
  });
});

describe("formatoDiaCorto", () => {
  it("lee el día civil guardado a medianoche UTC sin correrlo", () => {
    expect(formatoDiaCorto(new Date("2026-12-29T00:00:00Z"))).toBe("29 dic");
  });
});
