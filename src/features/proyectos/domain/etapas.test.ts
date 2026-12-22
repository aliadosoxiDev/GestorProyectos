import { describe, expect, it } from "vitest";
import { ESTADOS } from "./estados";
import { ETAPAS, etapaAlcanzada, etapaDe } from "./etapas";

describe("etapas del detalle", () => {
  it("cada estado está en exactamente una etapa", () => {
    const estados = ETAPAS.flatMap((e) => e.estados);
    expect([...estados].sort()).toEqual([...ESTADOS].sort());
  });

  it("lo que viene después de formular sigue en formulación", () => {
    expect(etapaDe("radicado").id).toBe("formulacion");
    expect(etapaDe("en_revision").id).toBe("estructuracion");
  });

  it("alcanza la etapa actual y las anteriores", () => {
    expect(etapaAlcanzada("ideacion", "en_formulacion")).toBe(true);
    expect(etapaAlcanzada("estructuracion", "expediente")).toBe(true);
    expect(etapaAlcanzada("estructuracion", "ideacion")).toBe(false);
    expect(etapaAlcanzada("formulacion", "en_revision")).toBe(false);
  });
});
