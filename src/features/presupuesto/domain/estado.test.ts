import { describe, expect, it } from "vitest";
import { armadoVencido, conEstadoVigente, MINUTOS_ARMADO_VENCIDO } from "./estado";

const ahora = new Date("2026-12-12T15:00:00Z");
const haceMinutos = (m: number) => new Date(ahora.getTime() - m * 60_000);
const fila = (datos: { estado: "pendiente" | "armando" | "listo" | "fallido"; armandoDesde: Date | null; updatedAt?: Date }) => ({
  updatedAt: ahora,
  error: null,
  ...datos,
});

describe("estado del presupuesto", () => {
  it("una corrida en curso dentro del tope sigue armando", () => {
    const f = fila({ estado: "armando", armandoDesde: haceMinutos(5) });
    expect(armadoVencido(f, ahora)).toBe(false);
    expect(conEstadoVigente(f, ahora)).toBe(f);
  });

  it("una corrida que pasó del tope cuenta como fallida, aunque el equipo haya editado después", () => {
    const f = fila({ estado: "armando", armandoDesde: haceMinutos(MINUTOS_ARMADO_VENCIDO + 1), updatedAt: haceMinutos(1) });
    expect(conEstadoVigente(f, ahora)).toMatchObject({ estado: "fallido", error: "Hugo no terminó de armarlo a tiempo." });
  });

  it("sin la fecha de inicio se mide con la última actualización", () => {
    expect(armadoVencido(fila({ estado: "armando", armandoDesde: null, updatedAt: haceMinutos(MINUTOS_ARMADO_VENCIDO + 1) }), ahora)).toBe(true);
    expect(armadoVencido(fila({ estado: "armando", armandoDesde: null, updatedAt: haceMinutos(1) }), ahora)).toBe(false);
  });

  it("los demás estados no cambian", () => {
    const f = fila({ estado: "listo", armandoDesde: haceMinutos(500) });
    expect(conEstadoVigente(f, ahora)).toBe(f);
    expect(conEstadoVigente(null, ahora)).toBeNull();
  });
});
