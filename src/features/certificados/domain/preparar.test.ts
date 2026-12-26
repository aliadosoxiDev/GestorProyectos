import { describe, expect, it } from "vitest";
import { etapaPropuesta, motivoParaNoPreparar, type EstadoPaquete } from "./preparar";

const vacio: EstadoPaquete = { plan: null, certificados: [], desactualizado: false };
const conPlan = (aprobadas: boolean): EstadoPaquete => ({
  ...vacio,
  plan: { estado: "listo", updatedAt: new Date(), error: null, fichaMaestra: { seleccion: { propuestas: [], ...(aprobadas ? { aprobadas: [] } : {}) } } },
});
const motivo = (paquete: EstadoPaquete, rehacer = false) => motivoParaNoPreparar({ modalidad: "oxi_reconstruccion", paquete, rehacer });

describe("preparar la propuesta de certificados", () => {
  it("se puede sin propuesta, con una fallida o con una desactualizada", () => {
    expect(motivo(vacio)).toBeNull();
    expect(motivo({ ...vacio, plan: { ...conPlan(false).plan!, estado: "fallido" } })).toBeNull();
    expect(motivo({ ...conPlan(true), desactualizado: true })).toBeNull();
  });

  it("no reemplaza una vigente salvo que lo pidan", () => {
    expect(etapaPropuesta(conPlan(false))).toBe("por_confirmar");
    expect(motivo(conPlan(false))).toContain("espera confirmación");
    expect(motivo(conPlan(true))).toContain("ya está confirmado");
    expect(motivo(conPlan(true), true)).toBeNull();
  });

  it("no se lanza dos veces ni en una modalidad sin paquete", () => {
    const enCurso: EstadoPaquete = { ...vacio, plan: { ...conPlan(false).plan!, estado: "redactando" } };
    expect(motivo(enCurso, true)).toContain("ya está trabajando");
    expect(motivoParaNoPreparar({ modalidad: "oxi_tradicional", paquete: vacio, rehacer: true })).toContain("modalidad ordinaria");
  });
});
