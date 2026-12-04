import { describe, expect, it } from "vitest";
import { avisoFase } from "./fases";
import { entidadNacionalCompetente } from "./lineas-inversion";

describe("aviso de fase", () => {
  it("avisa la dotación educativa en prefactibilidad", () => {
    expect(avisoFase({ fase: "prefactibilidad", lineaInversion: "educacion", tipoIntervencion: "dotacion" })).toMatch(/factibilidad/);
  });

  it("no avisa en factibilidad, con obra ni en otras líneas", () => {
    expect(avisoFase({ fase: "factibilidad", lineaInversion: "educacion", tipoIntervencion: "dotacion" })).toBeNull();
    expect(avisoFase({ fase: "prefactibilidad", lineaInversion: "educacion", tipoIntervencion: "obra_dotacion" })).toBeNull();
    expect(avisoFase({ fase: "prefactibilidad", lineaInversion: "salud", tipoIntervencion: "dotacion" })).toBeNull();
    expect(avisoFase({ fase: "", lineaInversion: "", tipoIntervencion: "" })).toBeNull();
  });
});

describe("entidad nacional competente", () => {
  it("sale de la línea de inversión", () => {
    expect(entidadNacionalCompetente("oxi_tradicional", "educacion")).toBe("Ministerio de Educación Nacional");
    expect(entidadNacionalCompetente("oxi_reconstruccion", "educacion")).toBe("Ministerio de Educación Nacional");
  });

  it("en reconstrucción, la gestión del riesgo es de la UNGRD", () => {
    expect(entidadNacionalCompetente("oxi_reconstruccion", "cambio_climatico")).toMatch(/Gestión del Riesgo/);
    expect(entidadNacionalCompetente("oxi_tradicional", "cambio_climatico")).toMatch(/Ministerio de Ambiente/);
  });
});
