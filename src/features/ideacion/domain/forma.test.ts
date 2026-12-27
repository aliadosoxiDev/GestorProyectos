import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { fallasDeForma, normalizarPerfil, pareceMarcador, revisarForma } from "./forma";

describe("pareceMarcador", () => {
  it.each(["", "  ", "problema_central", "null", "N/A", "objetivo.general"])("«%s» es un marcador", (texto) => {
    expect(pareceMarcador(texto)).toBe(true);
  });

  it.each(["Pereira", "Daño estructural de las sedes", "0 a 10"])("«%s» no lo es", (texto) => {
    expect(pareceMarcador(texto)).toBe(false);
  });
});

describe("revisarForma", () => {
  it("no dice nada de un perfil bien llenado", () => {
    expect(revisarForma(perfilBase)).toEqual([]);
  });

  it("marca con severidad alta un problema que es el nombre del campo", () => {
    const observaciones = revisarForma({ ...perfilBase, problema: "problema_central" });
    expect(observaciones).toHaveLength(1);
    expect(observaciones[0]).toMatchObject({ aspecto: "problema", severidad: "alta" });
    expect(observaciones[0].detalle).toContain("problema_central");
  });

  it("marca listas vacías o con elementos sin contenido", () => {
    const observaciones = revisarForma({ ...perfilBase, causas: [], efectos: ["null", "Hacinamiento"] });
    expect(observaciones.map((o) => o.detalle)).toEqual([
      "La lista de causas está vacía.",
      "La lista de efectos tiene elementos sin contenido real.",
    ]);
  });

  it("marca los productos que son restos de otro campo", () => {
    const con = (...productos: string[]) => fallasDeForma({ ...perfilBase, alternativa: { ...perfilBase.alternativa, productos } }).map((f) => f.campo);
    expect(con("Banco de maquinaria dotado (producto 2402125)", "[{", "nombre", "1092000000")).toEqual(["alternativa"]);
    expect(con("Banco de maquinaria dotado", "valor_base_cifras_promedio_de_las_cotizaciones")).toEqual(["alternativa"]);
    expect(con("Banco de maquinaria dotado (producto 2402125)")).toEqual([]);
  });

  it("marca con severidad alta las citas [n] que apuntan a fuentes inexistentes", () => {
    const observaciones = revisarForma({
      ...perfilBase,
      problema: "Daño en 165 colegios oficiales [1] y 58.000 estudiantes afectados [3].",
    });
    expect(observaciones).toEqual([
      expect.objectContaining({
        aspecto: "evidencia",
        severidad: "alta",
        detalle: expect.stringContaining("[3]"),
      }),
    ]);
  });
});

describe("normalizarPerfil", () => {
  it("trata como documento una fuente cuya URL no es web", () => {
    const fuentes = normalizarPerfil({
      ...perfilBase,
      fuentes: [
        { titulo: "Documento_Tecnico_MGA.docx", url: "expediente del proyecto", documento: null, aporta: "Alcance" },
        { titulo: "Lineamiento 2026", url: "expediente (Lineamiento.pdf) y https://mineducacion.gov.co/x.pdf", documento: null, aporta: "Criterios" },
        { titulo: "JUSTIFICACIÓN", url: "expediente del proyecto", documento: "JUSTIFICACIÓN DE PROYECTO_.docx", aporta: "Sustento" },
        { titulo: "DANE", url: "https://dane.gov.co/a.pdf", documento: null, aporta: "Contexto" },
        // Las dos formas de la ideación de Risaralda: el archivo solo en el título.
        { titulo: "Anexo_1_SedesEducativas.xlsx", url: null, documento: null, aporta: "Sedes" },
        { titulo: "ANEXO_2_Conectividad.docx (documento del expediente)", url: null, documento: null, aporta: "Perfiles" },
      ],
    }).fuentes;
    expect(fuentes.map((f) => [f.url, f.documento])).toEqual([
      [null, "Documento_Tecnico_MGA.docx"],
      ["https://mineducacion.gov.co/x.pdf", null],
      [null, "JUSTIFICACIÓN DE PROYECTO_.docx"],
      ["https://dane.gov.co/a.pdf", null],
      [null, "Anexo_1_SedesEducativas.xlsx"],
      [null, "ANEXO_2_Conectividad.docx"],
    ]);
  });

  it.each(["null", "$0", "0", "COP 0"])("deja sin costo un rango «%s»", (rango) => {
    expect(normalizarPerfil({ ...perfilBase, costoEstimado: { rango, base: "No hay base" } }).costoEstimado).toBeNull();
  });

  it("convierte los nulos escritos como texto, limpia citas en nombre y localización, y conserva lo demás", () => {
    const perfil = normalizarPerfil({
      ...perfilBase,
      nombre: "Reparación de las sedes oficiales [1]",
      localizacion: "Pereira, Risaralda [1]",
      vinculoEmergencia: "null",
      poblacion: { ...perfilBase.poblacion, fuente: "null" },
    });
    expect(perfil.nombre).toBe("Reparación de las sedes oficiales");
    expect(perfil.localizacion).toBe("Pereira, Risaralda");
    expect(perfil.vinculoEmergencia).toBeNull();
    expect(perfil.poblacion.fuente).toBeNull();
    expect(perfil.fuentes[0]).toMatchObject({ url: "https://ungrd.gov.co", documento: null });
    expect(perfil.costoEstimado).toEqual(perfilBase.costoEstimado);
  });
});

describe("fallasDeForma", () => {
  it("indica el campo que hay que reescribir en cada falla", () => {
    const fallas = fallasDeForma({
      ...perfilBase,
      // Lo que escribió Qwen en la ideación de Risaralda del 20 de diciembre de 2026.
      problema: "central",
      objetivosEspecificos: [],
      resumen: "Daño en 165 colegios oficiales [9] del departamento.",
    });
    expect(fallas.map((f) => f.campo)).toEqual(["problema", "objetivosEspecificos", "fuentes"]);
  });

  it("no encuentra fallas en un perfil bien llenado", () => {
    expect(fallasDeForma(perfilBase)).toEqual([]);
  });
});

describe("texto en otro alfabeto", () => {
  it("marca el campo con una palabra en chino a mitad de frase", () => {
    // Lo que escribió Qwen en el vínculo con la emergencia de Risaralda.
    const fallas = fallasDeForma({ ...perfilBase, vinculoEmergencia: "Es elegible, condición que满足 este proyecto." });
    expect(fallas).toHaveLength(1);
    expect(fallas[0].campo).toBe("vinculoEmergencia");
    expect(fallas[0].observacion.detalle).toContain("满足");
  });

  it("no marca los títulos de las fuentes ni el español con tildes", () => {
    const fuentes = perfilBase.fuentes.map((f, i) => (i === 0 ? { ...f, titulo: "Отчёт 2026" } : f));
    expect(fallasDeForma({ ...perfilBase, fuentes, resumen: `${perfilBase.resumen} Año, niñez y educación.` })).toEqual([]);
  });
});
