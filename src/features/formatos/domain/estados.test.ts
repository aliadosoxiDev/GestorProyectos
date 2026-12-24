import { describe, expect, it } from "vitest";
import { estadoPasoFormatos, formatosArrancando, formatosEnProceso } from "./estados";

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

describe("formatosArrancando", () => {
  it("detecta cuando la idea acaba de aprobarse y aún no tiene filas propias", () => {
    expect(formatosArrancando({ id: "idea-2", revisadaEn: hace(0.5) }, [], AHORA)).toBe(true);
    expect(formatosArrancando({ id: "idea-2", revisadaEn: hace(0.5) }, [{ ideacionId: "idea-1" }], AHORA)).toBe(true);
    expect(formatosArrancando({ id: "idea-2", revisadaEn: hace(0.5) }, [{ ideacionId: "idea-2" }], AHORA)).toBe(false);
  });

  it("expira pasada la ventana de arranque", () => {
    expect(formatosArrancando({ id: "idea-2", revisadaEn: hace(5) }, [], AHORA)).toBe(false);
  });
});

describe("estadoPasoFormatos", () => {
  const formato = (estado: "pendiente" | "llenando" | "listo" | "fallido", pendientes: string[] = [], minutos = 1) => ({
    estado,
    pendientes,
    updatedAt: hace(minutos),
  });

  it("espera la idea aprobada", () => {
    expect(estadoPasoFormatos(false, [formato("listo")], AHORA)).toEqual({ estado: "pendiente", detalle: "Al aprobar la idea" });
  });

  it("pide generarlos si aún no hay ninguno y no está arrancando", () => {
    expect(estadoPasoFormatos(true, [], AHORA)).toEqual({ estado: "actual", detalle: "Pendiente de generar" });
  });

  it("no pide nada si en la etapa no hay formatos por llenar", () => {
    expect(estadoPasoFormatos(true, [], AHORA, false, false)).toEqual({ estado: "pendiente", detalle: "Más adelante" });
  });

  it("muestra que Hugo está llenando mientras arranca o mientras el llenado avance", () => {
    expect(estadoPasoFormatos(true, [], AHORA, true)).toEqual({ estado: "actual", detalle: "Hugo está llenando" });
    expect(estadoPasoFormatos(true, [formato("listo"), formato("llenando")], AHORA).detalle).toBe("Hugo está llenando");
  });

  it("cuenta los completos y los que quedan con pendientes", () => {
    expect(estadoPasoFormatos(true, [formato("listo"), formato("listo")], AHORA)).toEqual({ estado: "hecho", detalle: "2 completos" });
    expect(estadoPasoFormatos(true, [formato("listo"), formato("listo", ["Firma"])], AHORA)).toEqual({
      estado: "hecho",
      detalle: "2 en el expediente",
    });
  });

  it("alerta si alguno falló o su llenado se cayó", () => {
    expect(estadoPasoFormatos(true, [formato("listo"), formato("fallido")], AHORA).estado).toBe("alerta");
    expect(estadoPasoFormatos(true, [formato("llenando", [], 25)], AHORA).estado).toBe("alerta");
  });
});
