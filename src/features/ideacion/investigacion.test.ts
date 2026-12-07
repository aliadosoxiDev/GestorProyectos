import { describe, expect, it } from "vitest";
import { claveUrl, depurarFuentes, textoInforme } from "./investigacion";
import type { InformeInvestigacion } from "./schemas";

const informe: InformeInvestigacion = {
  secciones: [
    {
      tema: "Población",
      hallazgos: [
        { dato: "Mocoa tiene 45.000 habitantes.", url: "https://terridata.dnp.gov.co/mocoa/", fecha: "2025" },
        { dato: "La matrícula rural cayó 12 %.", url: "https://inventada.gov.co/matricula", fecha: null },
        { dato: "El municipio es PDET.", url: null, fecha: null },
      ],
    },
    { tema: "Proyectos parecidos", hallazgos: [] },
  ],
  vacios: ["Decreto de calamidad pública de 2026"],
};

describe("claveUrl", () => {
  it("ignora fragmento, barra final y mayúsculas del dominio", () => {
    expect(claveUrl("https://DANE.gov.co/censo/#tabla")).toBe(claveUrl("https://dane.gov.co/censo"));
  });
  it("devuelve null si no es URL", () => expect(claveUrl("DANE, censo 2018")).toBeNull());
});

describe("depurarFuentes", () => {
  it("quita la URL de los hallazgos que citan una página que no se consultó", () => {
    const { informe: depurado, sinVerificar } = depurarFuentes(informe, ["https://terridata.dnp.gov.co/mocoa#poblacion"]);
    const [primero, segundo, tercero] = depurado.secciones[0].hallazgos;
    expect(primero.url).toBe("https://terridata.dnp.gov.co/mocoa/");
    expect(segundo.url).toBeNull();
    expect(tercero.url).toBeNull();
    expect(sinVerificar).toBe(1);
  });
});

describe("textoInforme", () => {
  it("arma una sección por tema con la fuente y deja lo que no tiene URL con los vacíos", () => {
    const texto = textoInforme(depurarFuentes(informe, ["https://terridata.dnp.gov.co/mocoa"]).informe);
    expect(texto).toBe(
      [
        "## Población",
        "- Mocoa tiene 45.000 habitantes. Fuente: https://terridata.dnp.gov.co/mocoa/ (2025)",
        "",
        "## Sin confirmar",
        "- La matrícula rural cayó 12 %.",
        "- El municipio es PDET.",
        "- Decreto de calamidad pública de 2026",
      ].join("\n"),
    );
  });
  it("no repite un vacío que el modelo puso también como hallazgo", () => {
    const texto = textoInforme({
      secciones: [{ tema: "Vacíos declarados", hallazgos: [{ dato: "Metas del plan de desarrollo.", url: null, fecha: "No aplica" }] }],
      vacios: ["metas del  plan de desarrollo"],
    });
    expect(texto).toBe("## Sin confirmar\n- Metas del plan de desarrollo.");
  });
  it("queda vacío si no hubo hallazgos ni vacíos", () => {
    expect(textoInforme({ secciones: [{ tema: "Población", hallazgos: [] }], vacios: [] })).toBe("");
  });
});
