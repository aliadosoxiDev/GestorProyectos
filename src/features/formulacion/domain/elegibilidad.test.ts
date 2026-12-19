import { describe, expect, it } from "vitest";
import { revisarElegibilidadDocumento } from "./elegibilidad";

const proyecto = {
  modalidad: "oxi_tradicional" as const,
  opcion: "fiducia" as const,
  lineaInversion: "educacion" as const,
  departamento: "Risaralda",
  municipios: ["Mistrató"],
};

describe("revisarElegibilidadDocumento", () => {
  it("un proyecto elegible no deja observaciones", () => {
    expect(revisarElegibilidadDocumento(proyecto)).toEqual([]);
  });

  it("una línea que el régimen no admite es alta y cita la norma", () => {
    const [o] = revisarElegibilidadDocumento({ ...proyecto, lineaInversion: "cultura" });
    expect(o).toMatchObject({ capitulo: "general", severidad: "alta" });
    expect(o.detalle).toContain("Fiducia");
  });

  it("lo que hay que sustentar es bajo y no tumba el dictamen", () => {
    const observaciones = revisarElegibilidadDocumento({ ...proyecto, modalidad: "oxi_reconstruccion" });
    expect(observaciones.map((o) => o.severidad)).toEqual(["baja"]);
    expect(observaciones[0].detalle).toContain("UNGRD");
  });

  it("sin clasificar no observa nada: lo pide la ficha", () => {
    expect(revisarElegibilidadDocumento({ ...proyecto, modalidad: null })).toEqual([]);
  });
});
