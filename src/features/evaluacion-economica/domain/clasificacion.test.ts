import { expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { conceptosRpc } from "./clasificacion";

const CATALOGOS = { insumos: { registros: [] }, ingresosYBeneficios: { registros: [] }, depreciacion: { registros: [] } } as unknown as Parameters<typeof conceptosRpc>[2];

it("los conceptos suman el total del presupuesto, también con el AIU de la obra", () => {
  const presupuesto = {
    ...presupuestoCompleto,
    componentes: [...presupuestoCompleto.componentes, { id: "o", nombre: "Obra", partidas: [partida({ id: "o1", aplicaIva: false, llevaAiu: true })] }],
    aiu: { administracion: 0.2, imprevistos: 0.02, utilidad: 0.05, fuente: null },
  };
  const conceptos = conceptosRpc(modeloCoherente(), presupuesto, CATALOGOS).filter((c) => c.hoja === "insumos" && c.clave !== "operacion");
  expect(conceptos.map((c) => c.clave)).toEqual(expect.arrayContaining(["aiu_administracion", "aiu_imprevistos", "aiu_utilidad"]));
  expect(conceptos.reduce((s, c) => s + c.mercado, 0)).toBeCloseTo(calcularPresupuesto(presupuesto).total, 0);
});
