import { expect, it, vi } from "vitest";
import { z } from "zod";
import { herramientasPresupuestoMga } from "./herramientas-presupuesto-mga";
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/env", () => ({ env: {} }));
it("anuncia esquemas compactos y exige versión en toda escritura", () => {
  for (const h of herramientasPresupuestoMga()) {
    const longitud = JSON.stringify(z.toJSONSchema(h.esquema, { io: "input" })).length;
    expect(longitud).toBeLessThan(6000);
    if (h.escribe) expect(h.esquema.shape.versionEsperada.safeParse(undefined).success).toBe(false);
  }
});
it("no permite que Claude presente una cifra como dicha por el equipo", () => {
  const h = herramientasPresupuestoMga().find((h) => h.nombre === "corregirPresupuesto")!;
  const cifra = { clave: "cantidad:x", valor: 1, cita: { documento: "a", fragmento: "1 unidad" }, motivo: "Cambio" };
  const datos = { proyecto: "P", pedidoExplicito: true, versionEsperada: 1, cifras: [cifra] };
  expect(h.esquema.safeParse(datos).success).toBe(true);
  expect(h.esquema.safeParse({ ...datos, cifras: [{ ...cifra, dichoPorEquipo: true }] }).success).toBe(false);
});
