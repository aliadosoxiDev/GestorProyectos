import { describe, expect, it } from "vitest";
import { cronogramaSchema, presupuestoSchema } from "./schemas";

const partida = { id: "1.1", concepto: "Portátil", unidad: "Unidad", valorUnitario: 1000, aplicaIva: true, flete: 0, cantidad: 10, cantidadEstimada: false, fuentePrecio: null, fuenteCantidad: null };
const base = { componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida] }], gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0.1, fuenteContingente: null };

describe("presupuestoSchema", () => {
  it("acepta un borrador con cifras pendientes y un contingente sobre el tope (eso es una alerta)", () => {
    const borrador = { ...base, porcentajeContingente: 0.15, componentes: [{ id: "c1", nombre: "Dotación", partidas: [{ ...partida, valorUnitario: null, cantidad: null }] }] };
    expect(presupuestoSchema.safeParse(borrador).success).toBe(true);
  });

  it("rechaza valores negativos, porcentajes en escala de 100 e ids repetidos", () => {
    expect(presupuestoSchema.safeParse({ ...base, componentes: [{ id: "c1", nombre: "Dotación", partidas: [{ ...partida, valorUnitario: -1 }] }] }).success).toBe(false);
    expect(presupuestoSchema.safeParse({ ...base, porcentajeContingente: 10 }).success).toBe(false);
    expect(presupuestoSchema.safeParse({ ...base, componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida, partida] }] }).success).toBe(false);
  });
});

describe("cronogramaSchema", () => {
  const actividad = { id: "1.1", etapa: "preparacion", nombre: "Contrato de fiducia", responsable: "Contribuyente", inicio: 0, semanas: 4, componenteId: null, fuente: null };

  it("cuenta semanas enteras desde 0 y al menos una de duración", () => {
    expect(cronogramaSchema.safeParse({ actividades: [actividad] }).success).toBe(true);
    expect(cronogramaSchema.safeParse({ actividades: [{ ...actividad, semanas: 0 }] }).success).toBe(false);
    expect(cronogramaSchema.safeParse({ actividades: [{ ...actividad, inicio: 1.5 }] }).success).toBe(false);
    expect(cronogramaSchema.safeParse({ actividades: [{ ...actividad, etapa: "otra" }] }).success).toBe(false);
  });
});
