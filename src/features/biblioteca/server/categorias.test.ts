import { describe, expect, it } from "vitest";
import { INDICE_PRUEBA } from "@test/fixtures/indice-referencia";
import { CATEGORIAS, ENTREGABLES_DE, ORDEN_CATEGORIAS, categoriaDe, formatoDe } from "../domain/categorias";

const documentos = INDICE_PRUEBA.documentos;

describe("categorías de la biblioteca", () => {
  it("cada categoría tiene al menos un archivo de la biblioteca de la firma, salvo las que solo se suben desde la app", () => {
    const soloApp = new Set(["conceptos", "aprobados", "observaciones", "propios", "precios"]);
    const usadas = new Set(documentos.map(categoriaDe));
    expect([...usadas].sort()).toEqual(ORDEN_CATEGORIAS.filter((c) => !soloApp.has(c)).sort());
  });

  it("un archivo subido desde la app conserva la categoría que se eligió", () => {
    expect(categoriaDe({ categoria: "conceptos" })).toBe("conceptos");
    expect(categoriaDe({ categoria: "certificados" })).toBe("certificados");
    expect(CATEGORIAS.conceptos.origen).toBe("propia");
    expect(CATEGORIAS.aprobados.origen).toBe("externa");
    expect(CATEGORIAS.observaciones.origen).toBe("externa");
  });

  it("separa certificados y diagnósticos de las plantillas", () => {
    const de = (id: string) => categoriaDe(documentos.find((d) => d.id === id)!);
    expect(de("certificado-alcalde")).toBe("certificados");
    expect(de("encuesta-diagnostica-tic")).toBe("diagnosticos");
    expect(de("ejemplo-cronograma")).toBe("diagnosticos");
    expect(de("plantilla-cronograma")).toBe("plantillas");
  });

  it("separa lo externo del conocimiento propio de Aliados Oxi", () => {
    const propios = documentos.filter((d) => CATEGORIAS[categoriaDe(d)].origen === "propia").map((d) => d.id);
    expect(propios).toHaveLength(13);
    expect(propios).toContain("certificado-alcalde");
    expect(propios).toContain("ejemplo-presupuesto");
    expect(CATEGORIAS[categoriaDe(documentos.find((d) => d.id === "anexo-1-requisitos-viabilidad")!)].origen).toBe("externa");
  });

  it("los entregables apuntan a archivos de la biblioteca", () => {
    const ids = new Set(documentos.map((d) => d.id));
    for (const id of Object.keys(ENTREGABLES_DE)) expect(ids, id).toContain(id);
  });

  it("reconoce el formato de cada original", () => {
    for (const d of documentos) expect(["PDF", "Excel", "Word"], d.archivo).toContain(formatoDe(d.archivo).formato);
  });
});
