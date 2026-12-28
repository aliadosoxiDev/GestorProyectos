import { describe, expect, it } from "vitest";
import { peorVeredicto, revisarElegibilidad, type ProyectoElegibilidad } from "./elegibilidad";

const base: ProyectoElegibilidad = {
  modalidad: "oxi_tradicional",
  opcion: "fiducia",
  lineaInversion: "educacion",
  departamento: "Risaralda",
  municipios: ["Mistrató"],
};

const regla = (p: ProyectoElegibilidad, codigo: "sector" | "territorio") => revisarElegibilidad(p).reglas.find((r) => r.codigo === codigo)!;

describe("revisarElegibilidad", () => {
  it("cumple con una línea admitida y un municipio ZOMAC", () => {
    const e = revisarElegibilidad(base);
    expect(e.veredicto).toBe("cumple");
    expect(e.municipios).toEqual([{ municipio: "Mistrató", veredicto: "cumple", detalle: expect.stringContaining("ZOMAC") }]);
  });

  it("no cumple con una línea que la opción Fiducia no admite", () => {
    const r = regla({ ...base, lineaInversion: "cultura" }, "sector");
    expect(r.veredicto).toBe("no_cumple");
    expect(r.fuente).toContain("Fiducia");
  });

  it("en Reconstrucción la línea sale del artículo 4 del Decreto 1389", () => {
    const r = regla({ ...base, modalidad: "oxi_reconstruccion", lineaInversion: "cultura" }, "sector");
    expect(r.veredicto).toBe("no_cumple");
    expect(r.fuente).toContain("Decreto 1389");
  });

  it("sin modalidad, opción o línea no decide", () => {
    expect(revisarElegibilidad({ ...base, lineaInversion: null }).veredicto).toBe("sin_datos");
    expect(regla({ ...base, opcion: null }, "territorio").veredicto).toBe("sin_datos");
    expect(regla({ ...base, departamento: null }, "territorio").veredicto).toBe("sin_datos");
  });

  it("un municipio que no es del departamento no cumple", () => {
    const e = revisarElegibilidad({ ...base, municipios: ["Mistrató", "Medellín"] });
    expect(e.veredicto).toBe("no_cumple");
    expect(e.municipios[1]).toMatchObject({ municipio: "Medellín", veredicto: "no_cumple" });
  });

  it("un municipio no focalizado queda por confirmar con el Anexo 3 en Fiducia", () => {
    const r = regla({ ...base, municipios: ["Dosquebradas"] }, "territorio");
    expect(r.veredicto).toBe("por_confirmar");
    expect(r.detalle).toContain("Anexo 3");
  });

  it("en Fiducia, uno focalizado y otro no queda por confirmar", () => {
    expect(regla({ ...base, municipios: ["Mistrató", "Dosquebradas"] }, "territorio").veredicto).toBe("por_confirmar");
  });

  it("en Convenio basta estar en parte en municipios focalizados", () => {
    const r = regla({ ...base, opcion: "convenio", municipios: ["Mistrató", "Dosquebradas"] }, "territorio");
    expect(r.veredicto).toBe("cumple");
    expect(r.fuente).toContain("Anexos 20 y 21");
  });

  it("en Convenio, un municipio no focalizado menciona los departamentos amazónicos", () => {
    expect(regla({ ...base, opcion: "convenio", municipios: ["Dosquebradas"] }, "territorio").detalle).toContain("amazónico");
  });

  it("en Reconstrucción cumple solo cuando todos los municipios tienen soporte", () => {
    const p = { ...base, modalidad: "oxi_reconstruccion" as const, municipios: ["Mistrató", "Dosquebradas"] };
    const parcial = regla({ ...p, municipiosSustentados: ["Mistrató"] }, "territorio");
    expect(parcial.veredicto).toBe("por_confirmar");
    expect(parcial.detalle).toContain("Falta el soporte de Dosquebradas.");
    expect(revisarElegibilidad({ ...p, municipiosSustentados: p.municipios }).veredicto).toBe("cumple");
    expect(regla({ ...p, municipios: [], municipiosSustentados: ["Mistrató"] }, "territorio").veredicto).toBe("por_confirmar");
  });

  it("en Reconstrucción todo municipio queda por confirmar hasta tener soporte, sea o no ZOMAC", () => {
    const e = revisarElegibilidad({ ...base, modalidad: "oxi_reconstruccion", municipios: ["Mistrató", "Dosquebradas"] });
    expect(e.veredicto).toBe("por_confirmar");
    expect(e.municipios.every((m) => m.veredicto === "por_confirmar")).toBe(true);
    expect(e.reglas[1].detalle).toContain("UNGRD");
    expect(e.reglas[1].detalle).toContain("certificación");
    expect(e.municipios[0].detalle).toContain("damnificados");
  });

  it("un proyecto de todo el departamento pide elegir los municipios focalizados", () => {
    const r = regla({ ...base, municipios: [] }, "territorio");
    expect(r.veredicto).toBe("por_confirmar");
    expect(r.detalle).toContain("municipios ZOMAC o PDET");
  });
});

describe("peorVeredicto", () => {
  it("ordena de cumple a no cumple", () => {
    expect(peorVeredicto([])).toBe("cumple");
    expect(peorVeredicto(["cumple", "por_confirmar"])).toBe("por_confirmar");
    expect(peorVeredicto(["sin_datos", "por_confirmar"])).toBe("sin_datos");
    expect(peorVeredicto(["sin_datos", "no_cumple", "cumple"])).toBe("no_cumple");
  });
});

describe("varios departamentos", () => {
  const conOtro = (municipio: string, opcion: "fiducia" | "convenio") => ({
    ...base,
    modalidad: "oxi_tradicional" as const,
    opcion,
    departamento: "Risaralda",
    municipios: ["Mistrató"],
    otrosTerritorios: [{ departamento: "Caldas", municipios: [municipio], entidad: null }],
  });

  it("revisa cada municipio en su propio departamento", () => {
    const e = revisarElegibilidad(conOtro("Manizales", "fiducia"));
    expect(e.municipios.map((m) => m.municipio)).toEqual(["Mistrató (Risaralda)", "Manizales (Caldas)"]);
    expect(e.municipios.map((m) => m.veredicto)).toEqual(["cumple", "por_confirmar"]);
    expect(regla(conOtro("Manizales", "fiducia"), "territorio").veredicto).toBe("por_confirmar");
  });

  it("en Convenio basta un municipio focalizado en cualquiera de ellos", () => {
    expect(regla(conOtro("Manizales", "convenio"), "territorio").veredicto).toBe("cumple");
  });

  it("no acepta un municipio de otro departamento", () => {
    expect(regla(conOtro("Pereira", "convenio"), "territorio").veredicto).toBe("no_cumple");
  });
});
