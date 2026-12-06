import { describe, expect, it } from "vitest";
import type { ComprobacionRequisito } from "@/db/schema";
import {
  aplicarComprobaciones,
  comprobacionesDelProyecto,
  respuestasEfectivas,
  veredictoPorComprobaciones,
} from "./comprobaciones";
import type { ResultadoSalida, SalidaEvaluador } from "./schemas";

const comprobacion = (id: string, extra: Partial<ComprobacionRequisito> = {}): ComprobacionRequisito => ({
  id,
  pregunta: `¿${id}?`,
  fuente: "norma",
  condicion: null,
  tipologias: [],
  ...extra,
});

const lista = [comprobacion("X.1"), comprobacion("X.2"), comprobacion("X.3", { condicion: "Solo si hay tres." })];

type Respuesta = ResultadoSalida["comprobaciones"][number];
const r = (id: string, respuesta: Respuesta["respuesta"]): Respuesta => ({ id, respuesta, evidencia: "" });

describe("veredictoPorComprobaciones", () => {
  it("todas sí es cumple y las que no aplican no cuentan", () => {
    expect(veredictoPorComprobaciones([r("X.1", "si"), r("X.2", "si"), r("X.3", "si")])).toBe("cumple");
    expect(veredictoPorComprobaciones([r("X.1", "si"), r("X.2", "si"), r("X.3", "no_aplica")])).toBe("cumple");
  });

  it("alguna no es parcial y ninguna sí es no cumple", () => {
    expect(veredictoPorComprobaciones([r("X.1", "si"), r("X.2", "no")])).toBe("parcial");
    expect(veredictoPorComprobaciones([r("X.1", "no"), r("X.2", "no"), r("X.3", "no_aplica")])).toBe("no_cumple");
  });

  it("si ninguna aplica, no aplica", () => {
    expect(veredictoPorComprobaciones([r("X.3", "no_aplica")])).toBe("no_aplica");
  });
});

describe("respuestasEfectivas", () => {
  it("sigue el orden del catálogo y descarta las que no están en él", () => {
    const efectivas = respuestasEfectivas(lista, [r("X.3", "si"), r("Y.9", "si"), r("X.2", "si"), r("X.1", "si")]);
    expect(efectivas.map((e) => e.id)).toEqual(["X.1", "X.2", "X.3"]);
  });

  it("una sin respuesta o un no aplica sin condición cuentan como no", () => {
    const efectivas = respuestasEfectivas(lista, [r("X.2", "no_aplica"), r("X.3", "no_aplica")]);
    expect(efectivas.map((e) => e.respuesta)).toEqual(["no", "no", "no_aplica"]);
    expect(efectivas[0].evidencia).toMatch(/no respondió/);
  });
});

describe("comprobacionesDelProyecto", () => {
  const requisitos = [
    { codigo: "A", comprobaciones: [comprobacion("A.1"), comprobacion("A.2", { tipologias: ["educacion_computo_tic"] })] },
    { codigo: "B", comprobaciones: [comprobacion("B.1", { tipologias: ["educacion_computo_tic"] })] },
    { codigo: "C", comprobaciones: [] },
  ];

  it("aplica las de todas las tipologías y las de la tipología del proyecto", () => {
    const mapa = comprobacionesDelProyecto(requisitos, "educacion_computo_tic");
    expect(mapa.get("A")?.map((c) => c.id)).toEqual(["A.1", "A.2"]);
    expect(mapa.get("B")?.map((c) => c.id)).toEqual(["B.1"]);
    expect(mapa.has("C")).toBe(false);
  });

  it("sin tipología, o con otra, el requisito sin comprobaciones que le apliquen queda sin lista", () => {
    for (const tipologia of [null, "educacion_mobiliario_menaje"]) {
      const mapa = comprobacionesDelProyecto(requisitos, tipologia);
      expect(mapa.get("A")?.map((c) => c.id)).toEqual(["A.1"]);
      expect(mapa.has("B")).toBe(false);
    }
  });
});

describe("aplicarComprobaciones", () => {
  const resultado = (codigo: string, extra: Partial<ResultadoSalida>): ResultadoSalida => ({
    codigo,
    comprobaciones: [],
    veredicto: "cumple",
    justificacion: "",
    documentosSoporte: [],
    accionRequerida: null,
    ...extra,
  });
  const salida = (resultados: ResultadoSalida[]): SalidaEvaluador => ({ resumen: "", riesgos: [], cartaSolicitud: null, resultados });

  it("el veredicto sale de las respuestas, no del modelo", () => {
    const { salida: final, detalle } = aplicarComprobaciones(
      salida([
        resultado("X", {
          comprobaciones: [r("X.1", "si"), r("X.2", "si"), r("X.3", "no_aplica")],
          veredicto: "parcial",
          accionRequerida: "Algo que no está en la lista",
        }),
      ]),
      new Map([["X", lista]]),
    );
    expect(final.resultados[0]).toMatchObject({ veredicto: "cumple", accionRequerida: null });
    expect(detalle).toEqual([expect.objectContaining({ codigo: "X", veredictoModelo: "parcial", veredicto: "cumple" })]);
  });

  it("si falta algo y el modelo no dijo qué aportar, lo arma con las preguntas en no", () => {
    const { salida: final } = aplicarComprobaciones(
      salida([resultado("X", { comprobaciones: [r("X.1", "si"), r("X.2", "no"), r("X.3", "no_aplica")] })]),
      new Map([["X", lista]]),
    );
    expect(final.resultados[0]).toMatchObject({ veredicto: "parcial", accionRequerida: "Aportar o completar: ¿X.2?" });
  });

  it("un requisito sin lista conserva el veredicto del modelo y queda sin respuestas", () => {
    const { salida: final, detalle } = aplicarComprobaciones(
      salida([resultado("Y", { comprobaciones: [r("Y.1", "no")], veredicto: "parcial" })]),
      new Map(),
    );
    expect(final.resultados[0]).toMatchObject({ veredicto: "parcial", comprobaciones: [] });
    expect(detalle).toEqual([]);
  });
});
