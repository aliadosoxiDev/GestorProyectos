import { describe, expect, it } from "vitest";
import { cambiosDesdeEvaluacion, hayCambios } from "./cambios-expediente";

const resultados = [
  { codigo: "R1", veredicto: "cumple" as const, documentosSoporte: ["Presupuesto.xlsx"] },
  { codigo: "R2", veredicto: "no_cumple" as const, documentosSoporte: [] },
  { codigo: "R3", veredicto: "parcial" as const, documentosSoporte: ["mga.pdf"] },
  { codigo: "R4", veredicto: "cumple" as const, documentosSoporte: ["Certificado.pdf"] },
];
const evaluadas = [
  { documentoId: "p", versionId: "p1", nombre: "Presupuesto.xlsx" },
  { documentoId: "m", versionId: "m1", nombre: "mga.pdf" },
  { documentoId: "c", versionId: "c1", nombre: "Certificado.pdf" },
];

describe("cambiosDesdeEvaluacion", () => {
  it("sin cambios no marca nada", () => {
    const vigentes = evaluadas.map((v) => ({ id: v.documentoId, versionId: v.versionId, nombre: v.nombre }));
    const cambios = cambiosDesdeEvaluacion({ evaluadas, vigentes, resultados });
    expect(hayCambios(cambios)).toBe(false);
    expect(cambios.requisitos).toEqual([]);
  });

  it("una versión nueva afecta a los requisitos que la citan, aunque el documento se haya renombrado", () => {
    const vigentes = [
      { id: "p", versionId: "p2", nombre: "Presupuesto final.xlsx" },
      { id: "m", versionId: "m1", nombre: "mga.pdf" },
      { id: "c", versionId: "c1", nombre: "Certificado.pdf" },
    ];
    expect(cambiosDesdeEvaluacion({ evaluadas, vigentes, resultados })).toEqual({
      nuevos: [],
      actualizados: ["Presupuesto final.xlsx"],
      eliminados: [],
      requisitos: ["R1"],
    });
  });

  it("un documento quitado afecta a los que lo citaban, sin importar mayúsculas", () => {
    const vigentes = [
      { id: "p", versionId: "p1", nombre: "Presupuesto.xlsx" },
      { id: "m", versionId: "m1", nombre: "mga.pdf" },
    ];
    const cambios = cambiosDesdeEvaluacion({
      evaluadas,
      vigentes,
      resultados: [...resultados, { codigo: "R5", veredicto: "cumple", documentosSoporte: [" certificado.PDF"] }],
    });
    expect(cambios).toMatchObject({ eliminados: ["Certificado.pdf"], requisitos: ["R4", "R5"] });
  });

  it("un documento nuevo afecta a los requisitos que no se cumplían del todo", () => {
    const vigentes = [
      ...evaluadas.map((v) => ({ id: v.documentoId, versionId: v.versionId, nombre: v.nombre })),
      { id: "n", versionId: "n1", nombre: "Licencia.pdf" },
    ];
    expect(cambiosDesdeEvaluacion({ evaluadas, vigentes, resultados })).toMatchObject({ nuevos: ["Licencia.pdf"], requisitos: ["R2", "R3"] });
  });

  it("si dos documentos se llamaban igual, el cambio de cualquiera marca a quien cite ese nombre", () => {
    const repetidas = [...evaluadas, { documentoId: "c2", versionId: "c2v1", nombre: "Certificado.pdf" }];
    const vigentes = [
      ...evaluadas.map((v) => ({ id: v.documentoId, versionId: v.versionId, nombre: v.nombre })),
      { id: "c2", versionId: "c2v2", nombre: "Certificado.pdf" },
    ];
    expect(cambiosDesdeEvaluacion({ evaluadas: repetidas, vigentes, resultados }).requisitos).toEqual(["R4"]);
  });
});
