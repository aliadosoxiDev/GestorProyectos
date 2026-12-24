import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { INDICE_PRUEBA } from "@test/fixtures/indice-referencia";
import { esOriginalDe, FORMATOS, formatosDelProyecto, ordenarFormatos, type DatosFormatos } from "../domain/catalogo";
import type { MomentoFormato } from "../domain/momentos";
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

const documentoPorId = (id: string) => INDICE_PRUEBA.documentos.find((d) => d.id === id) ?? null;
const SIN_SUBIDOS = new Set<string>();
const ids = (datos: Partial<DatosFormatos>, p = perfil(), subidos = SIN_SUBIDOS, momento: MomentoFormato = "documento_aprobado") =>
  formatosDelProyecto({ ...base, ...datos }, p, subidos, momento).formatos.map((f) => f.id);

describe("FORMATOS", () => {
  it("cada formato está en la biblioteca de referencia, con la misma extensión y con su guía", () => {
    for (const formato of Object.values(FORMATOS)) {
      expect(GUIAS[formato.id].length, formato.id).toBeGreaterThan(50);
      // Los que llegaron después, con la sincronización de la ART, no están en el corpus de prueba.
      if ("subido" in formato) continue;
      const doc = documentoPorId(formato.id);
      expect(doc, formato.id).not.toBeNull();
      expect(doc!.archivo.toLowerCase().endsWith(`.${formato.archivo}`), formato.id).toBe(true);
    }
  });
});

describe("formatosDelProyecto", () => {
  it("sin opción de vinculación deja la carta para después con su motivo", () => {
    const { formatos, diferidos } = formatosDelProyecto(base, perfil(), SIN_SUBIDOS, "documento_aprobado");
    expect(formatos.map((f) => f.id)).toEqual([
      "plantilla-requerimientos-mga",
      "anexo-8-matriz-riesgos",
      "certificado-alcalde",
      "certificado-planeacion-municipal",
    ]);
    expect(diferidos).toEqual([expect.objectContaining({ nombre: "Carta de presentación" })]);
  });

  it("llena cada formato en su etapa y deja los demás para después", () => {
    const dotacion = { modalidad: "oxi_reconstruccion", fase: "factibilidad", lineaInversion: "educacion", tipoIntervencion: "dotacion" } as const;
    const subidos = new Set(["anexo-10-oxi-r-carta-factibilidad"]);
    const en = (momento: MomentoFormato) => ids(dotacion, perfil(), subidos, momento);
    const diagnosticos = ["encuesta-diagnostico-dotacion-ie", "cuadros-diagnostico-educacion"];
    expect(en("ideacion")).toEqual(diagnosticos);
    expect(en("estructuracion")).toEqual(["anexo-8-matriz-riesgos", ...diagnosticos]);
    expect(en("formulacion")).toEqual(["plantilla-requerimientos-mga", "anexo-8-matriz-riesgos", ...diagnosticos]);
    expect(en("documento_aprobado")).toContain("anexo-10-oxi-r-carta-factibilidad");

    const plan = formatosDelProyecto({ ...base, ...dotacion }, perfil(), subidos, "ideacion");
    expect(plan.diferidos.map((d) => d.formato)).toEqual(["anexo-10-oxi-r-carta-factibilidad", "plantilla-requerimientos-mga", "anexo-8-matriz-riesgos"]);
    expect(plan.aplicables).toHaveLength(5);
  });

  it("elige la carta por fase y opción", () => {
    expect(ids({ opcion: "fiducia" })).toContain("anexo-6-carta-prefactibilidad-fiducia");
    expect(ids({ opcion: "convenio" })).toContain("anexo-19-carta-prefactibilidad-convenio");
    expect(ids({ opcion: "fiducia", fase: "factibilidad" })).toContain("carta-presentacion-factibilidad");
    expect(ids({ opcion: "convenio", fase: "factibilidad" })).toContain("anexo-22-carta-factibilidad-convenio");
  });

  it("en OXI-R llena el Anexo 9 o 10 si está en la biblioteca, sin esperar la opción", () => {
    const subidos = new Set(["anexo-9-oxi-r-carta-prefactibilidad", "anexo-10-oxi-r-carta-factibilidad"]);
    expect(ids({ modalidad: "oxi_reconstruccion" }, perfil(), subidos)).toContain("anexo-9-oxi-r-carta-prefactibilidad");
    expect(ids({ modalidad: "oxi_reconstruccion", fase: "factibilidad" }, perfil(), subidos)).toContain("anexo-10-oxi-r-carta-factibilidad");

    const { formatos, diferidos } = formatosDelProyecto({ ...base, modalidad: "oxi_reconstruccion" }, perfil(), SIN_SUBIDOS, "documento_aprobado");
    expect(formatos.some((f) => f.entregable === "carta")).toBe(false);
    expect(diferidos).toEqual([expect.objectContaining({ motivo: expect.stringContaining("Anexo 9") })]);
  });

  it("en OXI-R no llena ningún certificado: los redacta Hugo en la sección Certificados", () => {
    const certificados = (datos: Partial<DatosFormatos>) =>
      ids({ modalidad: "oxi_reconstruccion", lineaInversion: "educacion", tipoIntervencion: "dotacion", ...datos }, perfil("Estudiantes del resguardo indígena"))
        .filter((id) => FORMATOS[id as keyof typeof FORMATOS].entregable === "certificados");
    expect(certificados({})).toEqual([]);
    expect(certificados({ entidad: "Gobernación de Risaralda" })).toEqual([]);
    expect(ids({ modalidad: "oxi_reconstruccion", lineaInversion: "educacion", tipoIntervencion: "dotacion" })).toContain("encuesta-diagnostico-dotacion-ie");
  });

  it("reconoce el original subido por modalidad, fase, extensión y título", () => {
    const doc = {
      id: "anexo-9-formato-carta",
      titulo: "Anexo 9 Formato carta de presentación de proyecto en prefactibilidad OxI-R",
      archivo: "anexo-9.docx",
      modalidades: ["oxi_reconstruccion"],
      fases: ["prefactibilidad"],
      subido: { storagePath: "referencia/app/x.docx", mimeType: "", estado: "texto", ubicacionPendiente: false },
    } as unknown as Parameters<typeof esOriginalDe>[1];
    expect(esOriginalDe(FORMATOS["anexo-9-oxi-r-carta-prefactibilidad"], doc)).toBe(true);
    expect(esOriginalDe(FORMATOS["anexo-10-oxi-r-carta-factibilidad"], doc)).toBe(false);
    expect(esOriginalDe(FORMATOS["anexo-9-oxi-r-carta-prefactibilidad"], { ...doc, subido: undefined })).toBe(false);
    expect(esOriginalDe(FORMATOS["anexo-9-oxi-r-carta-prefactibilidad"], { ...doc, archivo: "anexo-9.pdf" })).toBe(false);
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

  it("mantiene el orden oficial de carpeta aunque las filas lleguen desordenadas", () => {
    const desordenados = [
      { formato: "certificado-secretaria-educacion" },
      { formato: "anexo-8-matriz-riesgos" },
      { formato: "anexo-9-oxi-r-carta-prefactibilidad" },
      { formato: "plantilla-requerimientos-mga" },
      { formato: "certificado-gobernador" },
    ];
    expect(ordenarFormatos(desordenados).map((f) => f.formato)).toEqual([
      "anexo-9-oxi-r-carta-prefactibilidad",
      "plantilla-requerimientos-mga",
      "anexo-8-matriz-riesgos",
      "certificado-gobernador",
      "certificado-secretaria-educacion",
    ]);
  });
});
