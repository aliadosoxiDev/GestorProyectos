import { describe, expect, it } from "vitest";
import type { Dato, ModeloMga } from "@/db/schema/modelos-mga";
import { revisarReferencias } from "./referencias";

const vacio: Dato<number> = { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: null, actualizadoEn: "2026-12-18T00:00:00.000Z" };

function modelo(cambios: { causas?: ModeloMga["identificacion"]["causas"]; objetivos?: ModeloMga["identificacion"]["objetivosEspecificos"]; productos?: ModeloMga["preparacion"]["productos"] }): ModeloMga {
  return {
    identificacion: {
      alineacion: [],
      problema: { enunciado: "", magnitud: { ...vacio, valor: null } as ModeloMga["identificacion"]["problema"]["magnitud"] },
      causas: cambios.causas ?? [{ id: "c1", texto: "Causa", padreId: null }],
      efectos: [],
      participantes: [],
      poblacion: { descripcion: "", afectada: vacio, objetivo: vacio, caracteristicas: [] },
      objetivoGeneral: "",
      objetivosEspecificos: cambios.objetivos ?? [{ id: "o1", texto: "Objetivo", causaIds: ["c1"] }],
    },
    sitios: [{ id: "s1", nombre: "Pijao", codigoOficial: null, municipio: "Pijao", coordenadas: null, beneficiarios: vacio }],
    preparacion: {
      productos: cambios.productos ?? [
        { id: "p1", objetivoId: "o1", codigoDnp: null, nombre: "Producto", unidad: null, sitioIds: ["s1"], componenteId: null, indicadores: [], actividades: [] },
      ],
      necesidades: [], alternativas: [], riesgos: [], operacion: null, beneficios: [],
    },
    evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
    programacion: { metasPorVigencia: [], fuentes: [], focalizacion: [] },
  };
}

describe("revisarReferencias", () => {
  it("un modelo con todas las relaciones resueltas no tiene problemas", () => {
    expect(revisarReferencias(modelo({}))).toEqual([]);
  });

  it("marca ids colgando en objetivos y productos", () => {
    const problemas = revisarReferencias(
      modelo({
        objetivos: [{ id: "o1", texto: "Objetivo", causaIds: ["c9"] }],
        productos: [{ id: "p1", objetivoId: "o9", codigoDnp: null, nombre: "Producto", unidad: null, sitioIds: ["s9"], componenteId: null, indicadores: [], actividades: [] }],
      }),
    );
    expect(problemas).toHaveLength(3);
  });

  it("una causa indirecta solo cuelga de una directa", () => {
    const problemas = revisarReferencias(
      modelo({
        causas: [
          { id: "c1", texto: "Directa", padreId: null },
          { id: "c2", texto: "Indirecta", padreId: "c1" },
          { id: "c3", texto: "Nieta", padreId: "c2" },
          { id: "c4", texto: "Huérfana", padreId: "c9" },
        ],
      }),
    );
    expect(problemas).toEqual([
      'La causa "Nieta" cuelga de otra indirecta: solo puede colgar de una directa.',
      'La causa "Huérfana" cuelga de una causa que no existe (c9).',
    ]);
  });

  it("un id repetido es un problema aunque esté en otra colección", () => {
    const problemas = revisarReferencias(modelo({ objetivos: [{ id: "c1", texto: "Objetivo", causaIds: ["c1"] }], productos: [] }));
    expect(problemas).toEqual(["El id c1 está repetido."]);
  });
});
