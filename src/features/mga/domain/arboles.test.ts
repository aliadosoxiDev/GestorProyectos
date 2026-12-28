import { describe, expect, it } from "vitest";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import type { ArbolDocumento } from "@/db/schema/formulaciones";
import { arbolesDelModelo, faltasDeArboles } from "./arboles";

function modeloConRamas() {
  const modelo = modeloCoherente();
  Object.assign(modelo.identificacion, {
    causas: [
      { id: "a", texto: "Vía sin mantenimiento", padreId: null },
      { id: "b", texto: "Sin maquinaria", padreId: null },
      { id: "b1", texto: "Sin recursos", padreId: "b" },
    ],
    efectos: [{ id: "e", texto: "Veredas aisladas", padreId: null }],
    objetivosEspecificos: [
      { id: "o1", texto: "Dotar de maquinaria", causaIds: ["b"] },
      { id: "o2", texto: "Mantener la vía", causaIds: ["a", "b"] },
    ],
  });
  return modelo;
}

const documento = (medios: string[][]): ArbolDocumento => ({
  centro: "Otro centro",
  efectos: [{ texto: "Veredas comunicadas", hijos: ["Menos costos de transporte"] }],
  causas: medios.map((hijos, i) => ({ texto: `Medio ${i}`, hijos })),
});

describe("arbolesDelModelo", () => {
  it("numera las ramas y cuelga las indirectas de su directa", () => {
    const { causas, efectos } = arbolesDelModelo(modeloConRamas(), null).problemas;
    expect(causas.map((c) => [c.numero, c.hijos.map((h) => h.numero)])).toEqual([["1", []], ["2", ["2.1"]]]);
    expect(efectos).toEqual([{ id: "e", numero: "1", texto: "Veredas aisladas", hijos: [] }]);
  });

  it("relaciona causas y objetivos en los dos sentidos", () => {
    const { problemas, objetivos } = arbolesDelModelo(modeloConRamas(), null);
    expect(objetivos.medios.map((m) => m.causas.map((c) => c.numero))).toEqual([["2"], ["1", "2"]]);
    expect(problemas.causas.map((c) => c.objetivos.map((o) => o.numero))).toEqual([["2"], ["1", "2"]]);
  });

  it("sin documento no hay fines ni medios indirectos", () => {
    const { objetivos } = arbolesDelModelo(modeloConRamas(), null);
    expect(objetivos.fines).toEqual([]);
    expect(objetivos.medios.flatMap((m) => m.hijos)).toEqual([]);
    expect(objetivos.indirectosSinUbicar).toBe(false);
  });

  it("toma del documento los fines y los medios indirectos, y del modelo el centro", () => {
    const { objetivos } = arbolesDelModelo(modeloConRamas(), documento([[], ["Contratar operarios"]]));
    expect(objetivos.centro).toBe(modeloConRamas().identificacion.objetivoGeneral);
    expect(objetivos.fines[0]).toEqual({ id: null, numero: "1", texto: "Veredas comunicadas", hijos: [{ id: null, numero: "1.1", texto: "Menos costos de transporte" }] });
    expect(objetivos.medios[1].hijos).toEqual([{ id: null, numero: "2.1", texto: "Contratar operarios" }]);
  });

  it("avisa si el documento trae medios indirectos de un objetivo que no está en el modelo", () => {
    const { objetivos } = arbolesDelModelo(modeloConRamas(), documento([["Contratar operarios"]]));
    expect(objetivos.medios.flatMap((m) => m.hijos)).toEqual([]);
    expect(objetivos.indirectosSinUbicar).toBe(true);
    expect(objetivos.fines).toHaveLength(1);
  });

  it("los medios indirectos siguen a su objetivo aunque se quite uno y se agregue otro", () => {
    const doc = documento([["Del quitado"], ["De maquinaria"], ["De la vía"]]);
    doc.causas[1].texto = "DOTAR de maquinária [1, p. 74]";
    doc.causas[2].texto = "Mantener la vía";
    const modelo = modeloConRamas();
    modelo.identificacion.objetivosEspecificos.push({ id: "o3", texto: "Capacitar a la junta", causaIds: [] });
    const { medios, indirectosSinUbicar } = arbolesDelModelo(modelo, doc).objetivos;
    expect(medios.map((m) => m.hijos.map((h) => h.texto))).toEqual([["De maquinaria"], ["De la vía"], []]);
    expect(indirectosSinUbicar).toBe(true);
  });
});

describe("faltasDeArboles", () => {
  it("un modelo coherente no tiene faltas", () => {
    expect(faltasDeArboles(modeloCoherente())).toEqual([]);
  });

  it("nombra lo que falta, también la causa que nadie atiende", () => {
    const modelo = modeloConRamas();
    modelo.identificacion.efectos = [];
    modelo.identificacion.objetivosEspecificos.pop();
    expect(faltasDeArboles(modelo)).toEqual(["los efectos", "un objetivo para la causa 1"]);
  });

  it("nombra el objetivo que no dice qué causa atiende", () => {
    const modelo = modeloConRamas();
    modelo.identificacion.objetivosEspecificos[0].causaIds = [];
    expect(faltasDeArboles(modelo)).toEqual(["la causa que atiende el objetivo 1"]);
  });

  it("sin objetivos lo dice una vez, no por cada causa", () => {
    const modelo = modeloConRamas();
    Object.assign(modelo.identificacion, { objetivosEspecificos: [], objetivoGeneral: " " });
    expect(faltasDeArboles(modelo)).toEqual(["el objetivo general", "los objetivos específicos"]);
  });
});
