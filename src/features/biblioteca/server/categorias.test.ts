import { describe, expect, it } from "vitest";
import indice from "../../../../contenido/referencia/indice.json";
import { CATEGORIAS, ENTREGABLES_DE, ORDEN_CATEGORIAS, categoriaDe, formatoDe } from "../domain/categorias";

type Doc = { id: string; tipo: "normativa" | "lista" | "plantilla" | "ejemplo"; archivo: string };
const documentos = indice.documentos as Doc[];

describe("categorías de la biblioteca", () => {
  it("cada categoría tiene al menos un archivo del índice, salvo las que solo se suben desde la app", () => {
    const soloApp = new Set(["conceptos", "aprobados", "observaciones", "propios", "precios"]);
    const usadas = new Set(documentos.map(categoriaDe));
    expect([...usadas].sort()).toEqual(ORDEN_CATEGORIAS.filter((c) => !soloApp.has(c)).sort());
  });

  it("un archivo subido desde la app conserva la categoría que se eligió", () => {
    expect(categoriaDe({ id: "concepto-tributario", tipo: "concepto", categoria: "conceptos" })).toBe("conceptos");
    expect(categoriaDe({ id: "formato-nuevo", tipo: "plantilla", categoria: "certificados" })).toBe("certificados");
    expect(CATEGORIAS.conceptos.origen).toBe("propia");
    expect(CATEGORIAS.aprobados.origen).toBe("externa");
    expect(CATEGORIAS.observaciones.origen).toBe("externa");
  });

  it("separa certificados y diagnósticos de las plantillas", () => {
    expect(categoriaDe({ id: "certificado-alcalde", tipo: "plantilla" })).toBe("certificados");
    expect(categoriaDe({ id: "encuesta-diagnostica-tic", tipo: "plantilla" })).toBe("diagnosticos");
    expect(categoriaDe({ id: "ejemplo-cronograma", tipo: "ejemplo" })).toBe("diagnosticos");
    expect(categoriaDe({ id: "plantilla-cronograma", tipo: "plantilla" })).toBe("plantillas");
  });

  it("separa lo externo del conocimiento propio de Aliados Oxi", () => {
    const propios = documentos.filter((d) => CATEGORIAS[categoriaDe(d)].origen === "propia").map((d) => d.id);
    expect(propios).toHaveLength(13);
    expect(propios).toContain("certificado-alcalde");
    expect(propios).toContain("ejemplo-presupuesto");
    expect(CATEGORIAS[categoriaDe({ id: "anexo-1-requisitos-viabilidad", tipo: "normativa" })].origen).toBe("externa");
  });

  it("los entregables apuntan a archivos que existen en el índice", () => {
    const ids = new Set(documentos.map((d) => d.id));
    for (const id of Object.keys(ENTREGABLES_DE)) expect(ids, id).toContain(id);
  });

  it("reconoce el formato de cada original", () => {
    for (const d of documentos) expect(["PDF", "Excel", "Word"], d.archivo).toContain(formatoDe(d.archivo).formato);
  });
});
