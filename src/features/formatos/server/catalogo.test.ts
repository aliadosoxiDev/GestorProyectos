import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { documentoPorId } from "@/features/referencia/server/referencia";
import { FORMATOS, formatosDelProyecto, type DatosFormatos } from "../catalogo";
import { GUIAS } from "./guias";

const perfil = (texto = "Estudiantes de secundaria de colegios públicos") =>
  ({ poblacion: { descripcion: texto, cantidad: null, fuente: null }, localizacion: "Pereira", problema: "", resumen: "" }) as unknown as PerfilIdea;

const base: DatosFormatos = {
  modalidad: "oxi_tradicional",
  opcion: null,
  fase: "prefactibilidad",
  lineaInversion: "transporte",
  tipoIntervencion: "obra",
  entidad: null,
  municipios: ["Pereira"],
};

const ids = (datos: Partial<DatosFormatos>, p = perfil()) => formatosDelProyecto({ ...base, ...datos }, p).formatos.map((f) => f.id);

describe("FORMATOS", () => {
  it("cada formato está en la biblioteca de referencia, con la misma extensión y con su guía", () => {
    for (const formato of Object.values(FORMATOS)) {
      const doc = documentoPorId(formato.id);
      expect(doc, formato.id).not.toBeNull();
      expect(doc!.archivo.toLowerCase().endsWith(`.${formato.archivo}`), formato.id).toBe(true);
      expect(GUIAS[formato.id].length, formato.id).toBeGreaterThan(50);
    }
  });
});

describe("formatosDelProyecto", () => {
  it("sin opción de vinculación deja la carta para después con su motivo", () => {
    const { formatos, diferidos } = formatosDelProyecto(base, perfil());
    expect(formatos.map((f) => f.id)).toEqual([
      "plantilla-requerimientos-mga",
      "anexo-8-matriz-riesgos",
      "certificado-alcalde",
      "certificado-planeacion-municipal",
    ]);
    expect(diferidos).toEqual([expect.objectContaining({ nombre: "Carta de presentación" })]);
  });

  it("elige la carta por fase y opción", () => {
    expect(ids({ opcion: "fiducia" })).toContain("anexo-6-carta-prefactibilidad-fiducia");
    expect(ids({ opcion: "convenio" })).toContain("anexo-19-carta-prefactibilidad-convenio");
    expect(ids({ opcion: "fiducia", fase: "factibilidad" })).toContain("carta-presentacion-factibilidad");
    expect(ids({ opcion: "convenio", fase: "factibilidad" })).toContain("anexo-22-carta-factibilidad-convenio");
    expect(ids({ opcion: "fiducia", modalidad: "oxi_reconstruccion" }).some((id) => id.includes("carta"))).toBe(false);
  });

  it("firma la gobernación si es la entidad o si el proyecto cubre varios municipios", () => {
    expect(ids({ entidad: "Gobernación de Risaralda" })).toContain("certificado-gobernador");
    expect(ids({ municipios: ["Pereira", "Dosquebradas"] })).toContain("certificado-planeacion-departamental");
    expect(ids({ entidad: "Alcaldía de Pereira" })).toContain("certificado-alcalde");
  });

  it("en educación suma la secretaría y, si hay dotación, los diagnósticos", () => {
    expect(ids({ lineaInversion: "educacion", tipoIntervencion: "obra" })).toEqual(expect.arrayContaining(["certificado-secretaria-educacion"]));
    expect(ids({ lineaInversion: "educacion", tipoIntervencion: "obra" })).not.toContain("encuesta-diagnostico-dotacion-ie");
    expect(ids({ lineaInversion: "educacion", tipoIntervencion: "dotacion" })).toEqual(
      expect.arrayContaining(["encuesta-diagnostico-dotacion-ie", "cuadros-diagnostico-educacion"]),
    );
  });

  it("suma el certificado de etnodesarrollo si la idea habla de comunidades étnicas", () => {
    expect(ids({}, perfil("Niños del resguardo indígena de Mistrató"))).toContain("certificado-plan-etnodesarrollo");
    expect(ids({})).not.toContain("certificado-plan-etnodesarrollo");
  });
});
