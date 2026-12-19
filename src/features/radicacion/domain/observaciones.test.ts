import { describe, expect, it } from "vitest";
import { diasParaResponder, estadoObservacion, observacionesPendientes, textoPlazo } from "./observaciones";

const hoy = "2026-12-19";

describe("observaciones de la radicación", () => {
  it("cuenta los días calendario hasta el plazo y deja de contarlos al responder", () => {
    expect(diasParaResponder({ plazo: "2026-12-29", respondidaEn: null }, hoy)).toBe(10);
    expect(diasParaResponder({ plazo: "2026-12-29", respondidaEn: new Date() }, hoy)).toBeNull();
    expect(diasParaResponder({ plazo: null, respondidaEn: null }, hoy)).toBeNull();
  });

  it("avisa cuando el plazo está cerca o ya venció", () => {
    expect(estadoObservacion({ plazo: "2026-12-29", respondidaEn: null }, hoy)).toBe("abierta");
    expect(estadoObservacion({ plazo: "2026-12-22", respondidaEn: null }, hoy)).toBe("por_vencer");
    expect(estadoObservacion({ plazo: "2026-12-18", respondidaEn: null }, hoy)).toBe("vencida");
    expect(estadoObservacion({ plazo: null, respondidaEn: null }, hoy)).toBe("abierta");
    expect(estadoObservacion({ plazo: "2026-12-18", respondidaEn: new Date() }, hoy)).toBe("respondida");
  });

  it("dice el plazo en palabras", () => {
    expect(textoPlazo({ plazo: "2026-12-19", respondidaEn: null }, hoy)).toBe("Vence hoy");
    expect(textoPlazo({ plazo: "2026-12-20", respondidaEn: null }, hoy)).toBe("Queda 1 día");
    expect(textoPlazo({ plazo: "2026-12-17", respondidaEn: null }, hoy)).toBe("Venció hace 2 días");
  });

  it("ordena las pendientes por plazo y deja al final las que no tienen", () => {
    const lista = [
      { id: "a", plazo: null, respondidaEn: null },
      { id: "b", plazo: "2026-12-30", respondidaEn: null },
      { id: "c", plazo: "2026-12-21", respondidaEn: null },
      { id: "d", plazo: "2026-12-20", respondidaEn: new Date() },
    ];
    expect(observacionesPendientes(lista).map((o) => o.id)).toEqual(["c", "b", "a"]);
  });
});
