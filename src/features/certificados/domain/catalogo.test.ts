import { describe, expect, it } from "vitest";
import { CERTIFICADOS_OXI_R, certificadosDelProyecto, esDepartamental, quienFirma, tipoCertificado } from "./catalogo";

describe("certificadosDelProyecto", () => {
  it("en OXI-R pide afectación, planeación, precios y único", () => {
    const { tipos, motivo } = certificadosDelProyecto({ modalidad: "oxi_reconstruccion" });
    expect(motivo).toBeNull();
    expect(tipos.map((t) => t.id)).toEqual(["afectacion", "planeacion", "precios", "unico"]);
  });

  it("sin modalidad o en la ordinaria no hay certificados y dice por qué", () => {
    expect(certificadosDelProyecto({ modalidad: null }).motivo).toMatch(/modalidad/);
    expect(certificadosDelProyecto({ modalidad: "oxi_tradicional" })).toEqual({ tipos: [], motivo: expect.stringContaining("Formatos del expediente") });
  });

  it("solo el de afectación lleva anexo y cada uno tiene requisito y guía", () => {
    expect(CERTIFICADOS_OXI_R.filter((c) => c.anexo).map((c) => c.id)).toEqual(["afectacion"]);
    for (const c of CERTIFICADOS_OXI_R) {
      expect(c.requisito.length, c.id).toBeGreaterThan(80);
      expect(c.guia.length, c.id).toBeGreaterThan(200);
    }
    expect(tipoCertificado("nada")).toBeUndefined();
  });
});

describe("quién firma", () => {
  const risaralda = { entidad: "Departamento de Risaralda", departamento: "Risaralda", municipios: ["Apía", "Balboa"] };

  it("la gobernación si es la entidad o si hay varios municipios", () => {
    expect(esDepartamental(risaralda)).toBe(true);
    expect(esDepartamental({ entidad: null, municipios: ["Apía", "Balboa"] })).toBe(true);
    expect(esDepartamental({ entidad: "Alcaldía de Apía", municipios: ["Apía"] })).toBe(false);
  });

  it("el representante o planeación del territorio", () => {
    expect(quienFirma(tipoCertificado("afectacion")!, risaralda)).toBe("El gobernador, representante legal del departamento de Risaralda.");
    expect(quienFirma(tipoCertificado("precios")!, { entidad: null, departamento: "Risaralda", municipios: ["Apía"] })).toBe("La secretaría de planeación del municipio de Apía.");
  });
});
