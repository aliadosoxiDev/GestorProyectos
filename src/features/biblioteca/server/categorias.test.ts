import { describe, expect, it } from "vitest";
import indice from "../../../../data/referencia/indice.json";
import { ENTREGABLES_DE, ORDEN_CATEGORIAS, categoriaDe, formatoDe } from "../categorias";

type Doc = { id: string; tipo: "normativa" | "lista" | "plantilla" | "ejemplo"; archivo: string };
const documentos = indice.documentos as Doc[];

describe("categorías de la biblioteca", () => {
  it("cada categoría tiene al menos un archivo del índice", () => {
    const usadas = new Set(documentos.map(categoriaDe));
    expect([...usadas].sort()).toEqual([...ORDEN_CATEGORIAS].sort());
  });

  it("separa certificados y diagnósticos de las plantillas", () => {
    expect(categoriaDe({ id: "certificado-alcalde", tipo: "plantilla" })).toBe("certificados");
    expect(categoriaDe({ id: "encuesta-diagnostica-tic", tipo: "plantilla" })).toBe("diagnosticos");
    expect(categoriaDe({ id: "ejemplo-cronograma", tipo: "ejemplo" })).toBe("diagnosticos");
    expect(categoriaDe({ id: "plantilla-cronograma", tipo: "plantilla" })).toBe("plantillas");
  });

  it("los entregables apuntan a archivos que existen en el índice", () => {
    const ids = new Set(documentos.map((d) => d.id));
    for (const id of Object.keys(ENTREGABLES_DE)) expect(ids, id).toContain(id);
  });

  it("reconoce el formato de cada original", () => {
    for (const d of documentos) expect(["PDF", "Excel", "Word"], d.archivo).toContain(formatoDe(d.archivo).formato);
  });
});
