import { describe, expect, it } from "vitest";
import { ESPERA_A_CLAUDE, esperaAClaude, motivoParaNoRecibir } from "./entrega";
import type { EstadoPaquete } from "./preparar";

const viejo = new Date(0);
const paquete = (aprobadas: boolean, cambios: Partial<EstadoPaquete> = {}): EstadoPaquete => ({
  plan: { estado: "listo", updatedAt: viejo, error: null, fichaMaestra: { seleccion: { propuestas: [], ...(aprobadas && { aprobadas: [] }) } } },
  certificados: [],
  desactualizado: false,
  ...cambios,
});

describe("motivoParaNoRecibir", () => {
  it("solo recibe documentos de un paquete confirmado, vigente y sin Hugo trabajando", () => {
    expect(motivoParaNoRecibir(paquete(true))).toBeNull();
    expect(motivoParaNoRecibir(paquete(false))).toMatch(/espera confirmación/);
    expect(motivoParaNoRecibir(paquete(true, { plan: null }))).toMatch(/no tiene una propuesta/);
    expect(motivoParaNoRecibir(paquete(true, { desactualizado: true }))).toMatch(/preparar otra/);
    const enCola = { tipo: "unico", ambito: "", estado: "pendiente" as const, updatedAt: new Date(), descartado: false };
    expect(motivoParaNoRecibir(paquete(true, { certificados: [enCola] }))).toMatch(/Hugo está trabajando/);
  });

  it("un documento que espera a Claude no cuenta como trabajo de Hugo", () => {
    const espera = { tipo: "unico", ambito: "", estado: "fallido" as const, error: ESPERA_A_CLAUDE, updatedAt: new Date(), descartado: false };
    expect(esperaAClaude(espera)).toBe(true);
    expect(motivoParaNoRecibir(paquete(true, { certificados: [espera] }))).toBeNull();
  });
});
