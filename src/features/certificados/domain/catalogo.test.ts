import { describe, expect, it } from "vitest";
import { ambitoNormalizado, CERTIFICADOS_OXI_R, certificadosDelProyecto, esDepartamental, nombreCertificado, quienFirma, tipoCertificado, esPlaneacion } from "./catalogo";

describe("certificadosDelProyecto", () => {
  it("en OXI-R van siempre afectación, planeación, precios y único, y Hugo propone los demás", () => {
    const { tipos, motivo } = certificadosDelProyecto({ modalidad: "oxi_reconstruccion" });
    expect(motivo).toBeNull();
    expect(tipos.filter((t) => !t.propuesto).map((t) => t.id)).toEqual(["afectacion", "planeacion", "precios", "unico"]);
    expect(tipos.filter((t) => t.propuesto).map((t) => t.id)).toEqual(["sectorial", "alcalde", "etnico", "cotizacion"]);
  });

  it("sin modalidad o en la ordinaria no hay certificados y dice por qué", () => {
    expect(certificadosDelProyecto({ modalidad: null }).motivo).toMatch(/modalidad/);
    expect(certificadosDelProyecto({ modalidad: "oxi_tradicional" })).toEqual({ tipos: [], motivo: expect.stringContaining("Formatos del expediente") });
  });

  it("cada uno tiene requisito y guía, y los propuestos dicen cuándo van", () => {
    for (const c of CERTIFICADOS_OXI_R) {
      expect(c.requisito.length, c.id).toBeGreaterThan(80);
      expect(c.guia.length, c.id).toBeGreaterThan(200);
      if (c.propuesto) expect("cuando" in c && c.cuando.length, c.id).toBeGreaterThan(80);
      else expect(c.alcance, c.id).toBe("proyecto");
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

describe("ámbito", () => {
  it("nombra el documento con su municipio, secretaría o grupo", () => {
    expect(nombreCertificado(tipoCertificado("alcalde")!, "Apía")).toBe("Certificado del alcalde de Apía");
    expect(nombreCertificado(tipoCertificado("etnico")!, "Mistrató")).toBe("Certificado de plan de vida o etnodesarrollo de Mistrató");
    expect(nombreCertificado(tipoCertificado("sectorial")!, "Secretaría de Educación Departamental")).toBe("Certificado de la Secretaría de Educación Departamental");
    expect(nombreCertificado(tipoCertificado("cotizacion")!, "Computadores y muebles de carga")).toBe("Solicitud de cotización. Computadores y muebles de carga");
    expect(nombreCertificado(tipoCertificado("unico")!, "")).toBe("Certificado único");
  });

  it("usa el municipio como está en la ficha y dice quién firma en cada uno", () => {
    expect(ambitoNormalizado(" APIA ", ["Apía", "Balboa"])).toBe("Apía");
    expect(ambitoNormalizado("Pereira", ["Apía"])).toBe("");
    const ficha = { entidad: "Departamento de Risaralda", departamento: "Risaralda", municipios: ["Apía", "Balboa"] };
    expect(quienFirma(tipoCertificado("alcalde")!, ficha, "Apía")).toBe("El alcalde del municipio de Apía.");
    expect(quienFirma(tipoCertificado("etnico")!, ficha, "Apía")).toMatch(/planeación del municipio de Apía y la autoridad étnica/);
  });
});

it("planeación no cuenta como secretaría del sector, salvo que también lleve uno", () => {
  for (const a of ["Secretaría de Planeación de Risaralda", "Secretaría de Planeación Departamental", "Secretaría Departamental de Planeación", "Planeación municipal"]) expect(esPlaneacion(a)).toBe(true);
  for (const a of ["Secretaría de Educación Departamental de Risaralda", "Secretaría de Planeación e Infraestructura", "Secretaría de Salud"]) expect(esPlaneacion(a)).toBe(false);
});
