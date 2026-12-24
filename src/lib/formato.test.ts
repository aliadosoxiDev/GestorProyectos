import { describe, expect, it } from "vitest";
import { enumerar, formatoDiaCorto, formatoDiaRelativo, formatoFechaCorta, formatoTamano } from "./formato";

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

describe("formatoDiaRelativo", () => {
  it("cambia de día a medianoche de Colombia, no de UTC", () => {
    const ahora = new Date("2026-12-24T03:00:00Z"); // 23 dic, 10 p. m.
    expect(formatoDiaRelativo("2026-12-23T06:00:00Z", ahora)).toBe("hoy");
    expect(formatoDiaRelativo("2026-12-23T04:00:00Z", ahora)).toBe("ayer");
    expect(formatoDiaRelativo("2026-12-20T15:00:00Z", ahora)).toBe("20 dic");
  });
});

describe("formatoDiaCorto", () => {
  it("lee el día civil guardado a medianoche UTC sin correrlo", () => {
    expect(formatoDiaCorto(new Date("2026-12-29T00:00:00Z"))).toBe("29 dic");
  });
});

describe("enumerar", () => {
  it("une con comas y la última con y", () => {
    expect(enumerar([])).toBe("");
    expect(enumerar(["Nombre"])).toBe("Nombre");
    expect(enumerar(["Nombre", "Resumen", "Causa 2"])).toBe("Nombre, Resumen y Causa 2");
  });
});
