import { describe, expect, it } from "vitest";
import type { EstadoProyecto } from "@/db/schema";
import { cifrasDeCartera } from "./cifras";

const cartera = (...estados: EstadoProyecto[]) => estados.map((estado) => ({ estado }));

describe("cifrasDeCartera", () => {
  it("cuenta como radicado lo que ya pasó por ahí, tenga decisión o no", () => {
    expect(cifrasDeCartera(cartera("ideacion", "listo", "radicado", "radicado", "aprobado", "aprobado", "rechazado"))).toEqual({
      radicados: 5,
      decididos: 3,
      aprobados: 2,
      aprobacion: 67,
    });
  });

  it("sin decisiones no hay tasa de aprobación", () => {
    expect(cifrasDeCartera(cartera("radicado")).aprobacion).toBeNull();
  });
});
