import { describe, expect, it } from "vitest";
import type { Veredicto } from "@/db/schema";
import { consolidarCorridas, veredictoMayoritario } from "./consolidar";
import type { RiesgoSalida, SalidaEvaluador } from "../schemas";

/** Una corrida con un veredicto por código y los riesgos dados. */
function corrida(id: string, veredictos: Record<string, Veredicto>, riesgos: RiesgoSalida[] = []): SalidaEvaluador {
  return {
    resumen: `resumen ${id}`,
    cartaSolicitud: `carta ${id}`,
    riesgos,
    resultados: Object.entries(veredictos).map(([codigo, veredicto]) => ({
      codigo,
      comprobaciones: [],
      veredicto,
      justificacion: `${codigo} ${veredicto} en ${id}`,
      documentosSoporte: [],
      accionRequerida: null,
    })),
  };
}

const riesgo = (codigo: string | null, descripcion: string, severidad: RiesgoSalida["severidad"] = "media"): RiesgoSalida => ({
  codigo,
  severidad,
  descripcion,
});

describe("veredictoMayoritario", () => {
  it("gana el de más votos", () => {
    expect(veredictoMayoritario({ cumple: 2, parcial: 1, no_cumple: 0, no_aplica: 0 })).toBe("cumple");
  });

  it("en un empate gana el más exigente", () => {
    expect(veredictoMayoritario({ cumple: 1, parcial: 1, no_cumple: 1, no_aplica: 0 })).toBe("no_cumple");
    expect(veredictoMayoritario({ cumple: 1, parcial: 0, no_cumple: 0, no_aplica: 1 })).toBe("cumple");
  });
});

describe("consolidarCorridas", () => {
  it("una sola corrida queda igual y sin discrepancias", () => {
    const salida = consolidarCorridas([corrida("a", { R1: "cumple", R2: "parcial" }, [riesgo("R2", "x")])]);
    expect(salida.corridas).toBe(1);
    expect(salida.resultados.map((r) => [r.codigo, r.veredicto, r.discrepancias.length])).toEqual([
      ["R1", "cumple", 0],
      ["R2", "parcial", 0],
    ]);
    expect(salida.riesgos).toEqual([{ ...riesgo("R2", "x"), corridas: 1 }]);
  });

  it("cada requisito queda con la mayoría y guarda la discrepancia", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "cumple", R2: "cumple" }),
      corrida("b", { R1: "parcial", R2: "cumple" }),
      corrida("c", { R1: "cumple", R2: "cumple" }),
    ]);
    const [r1, r2] = salida.resultados;
    expect(r1).toMatchObject({
      veredicto: "cumple",
      justificacion: "R1 cumple en a",
      votos: { cumple: 2, parcial: 1, no_cumple: 0, no_aplica: 0 },
      discrepancias: [{ veredicto: "parcial", justificacion: "R1 parcial en b", corridas: 1 }],
    });
    expect(r2.discrepancias).toEqual([]);
  });

  it("el resumen y la carta salen de la corrida que más coincide", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "parcial", R2: "no_cumple" }),
      corrida("b", { R1: "cumple", R2: "cumple" }),
      corrida("c", { R1: "cumple", R2: "cumple" }),
    ]);
    expect(salida.resumen).toBe("resumen b");
    expect(salida.cartaSolicitud).toBe("carta b");
  });

  it("un requisito que una corrida no evaluó queda marcado", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "cumple" }),
      corrida("b", { R1: "cumple" }),
      corrida("c", {}),
    ]);
    expect(salida.resultados[0].veredicto).toBe("cumple");
    expect(salida.resultados[0].discrepancias).toEqual([
      { veredicto: "cumple", justificacion: "Una corrida no evaluó este requisito.", corridas: 0 },
    ]);
  });

  it("conserva solo los riesgos que señaló la mayoría, ordenados por severidad", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "parcial", R2: "parcial", R3: "cumple" }, [riesgo("R1", "r1 en a"), riesgo("R3", "solo en a")]),
      corrida("b", { R1: "parcial", R2: "parcial", R3: "cumple" }, [
        riesgo("R2", "r2 en b", "alta"),
        riesgo("R1", "r1 en b"),
      ]),
      corrida("c", { R1: "parcial", R2: "parcial", R3: "cumple" }, [riesgo("R2", "r2 en c", "alta")]),
    ]);
    expect(salida.riesgos).toEqual([
      { codigo: "R2", severidad: "alta", descripcion: "r2 en b", corridas: 2 },
      { codigo: "R1", severidad: "media", descripcion: "r1 en a", corridas: 2 },
    ]);
  });

  it("descarta riesgos de un requisito que no aplica", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "no_aplica" }, [riesgo("R1", "x")]),
      corrida("b", { R1: "no_aplica" }, [riesgo("R1", "y")]),
    ]);
    expect(salida.riesgos).toEqual([]);
  });

  it("agrupa los riesgos generales entre sí", () => {
    const salida = consolidarCorridas([
      corrida("a", { R1: "cumple" }, [riesgo(null, "general a")]),
      corrida("b", { R1: "cumple" }, [riesgo(null, "general b")]),
      corrida("c", { R1: "cumple" }),
    ]);
    expect(salida.riesgos).toEqual([{ codigo: null, severidad: "media", descripcion: "general a", corridas: 2 }]);
  });

  it("la lista de chequeo sale de una corrida con el veredicto elegido y lleva los votos de todas", () => {
    const conRespuestas = (id: string, b: "si" | "no"): SalidaEvaluador => {
      const salida = corrida(id, { X: b === "si" ? "cumple" : "parcial" });
      salida.resultados[0].comprobaciones = [
        { id: "X.1", respuesta: "si", evidencia: `X.1 en ${id}` },
        { id: "X.2", respuesta: b, evidencia: `X.2 en ${id}` },
      ];
      return salida;
    };
    const [x] = consolidarCorridas([conRespuestas("a", "no"), conRespuestas("b", "si"), conRespuestas("c", "no")]).resultados;

    expect(x.veredicto).toBe("parcial");
    expect(x.comprobaciones.map((c) => [c.id, c.respuesta, c.votos])).toEqual([
      ["X.1", "si", { si: 3, no: 0, no_aplica: 0 }],
      ["X.2", "no", { si: 1, no: 2, no_aplica: 0 }],
    ]);
    // La evidencia es la de la misma corrida que la justificación.
    expect(x.comprobaciones[1].evidencia).toBe(x.justificacion.replace("X parcial", "X.2"));
  });

  it("con comprobaciones vota cada pregunta: tres corridas que fallan cada una en una distinta cumplen", () => {
    const fallaEn = (id: string, falla: string): SalidaEvaluador => {
      const salida = corrida(id, { X: "parcial" });
      salida.resultados[0].comprobaciones = ["X.1", "X.2", "X.3"].map((c) => ({
        id: c,
        respuesta: c === falla ? "no" : "si",
        evidencia: `${c} en ${id}`,
      }));
      return salida;
    };
    const { resultados, riesgos } = consolidarCorridas([fallaEn("a", "X.1"), fallaEn("b", "X.2"), fallaEn("c", "X.3")]);
    const [x] = resultados;

    expect(x.veredicto).toBe("cumple");
    expect(x.accionRequerida).toBeNull();
    expect(x.votos).toBeNull();
    expect(x.comprobaciones.map((c) => [c.id, c.respuesta, c.votos.si, c.votos.no])).toEqual([
      ["X.1", "si", 2, 1],
      ["X.2", "si", 2, 1],
      ["X.3", "si", 2, 1],
    ]);
    // La evidencia es de una corrida que dio la respuesta ganadora.
    expect(x.comprobaciones[0].evidencia).not.toBe("X.1 en a");
    // Ninguna corrida respondió como la votación: su justificación hablaría de un faltante.
    expect(x.justificacion).toBe("Cumple las 3 comprobaciones.");
    expect(riesgos).toEqual([]);
  });

  it("con comprobaciones, un requisito que cumple por votación queda sin riesgos aunque la mayoría los señalara", () => {
    const con = (id: string, respuesta: "si" | "no"): SalidaEvaluador => {
      const salida = corrida(id, { X: respuesta === "si" ? "cumple" : "parcial", R: "parcial" }, [riesgo("X", `x en ${id}`), riesgo("R", `r en ${id}`)]);
      salida.resultados[0].comprobaciones = [{ id: "X.1", respuesta, evidencia: id }];
      return salida;
    };
    const salida = consolidarCorridas([con("a", "no"), con("b", "si"), con("c", "si")]);
    expect(salida.resultados[0].veredicto).toBe("cumple");
    expect(salida.riesgos.map((r) => r.codigo)).toEqual(["R"]);
  });

  it("con comprobaciones, un empate se resuelve hacia el no", () => {
    const con = (id: string, respuesta: "si" | "no" | "no_aplica"): SalidaEvaluador => {
      const salida = corrida(id, { X: "cumple" });
      salida.resultados[0].comprobaciones = [{ id: "X.1", respuesta, evidencia: id }];
      return salida;
    };
    const [x] = consolidarCorridas([con("a", "si"), con("b", "no"), con("c", "no_aplica")], { "X.1": "¿Trae el certificado?" }).resultados;
    expect(x.comprobaciones[0].respuesta).toBe("no");
    expect(x.veredicto).toBe("no_cumple");
    expect(x.accionRequerida).toBe("Aportar o completar: ¿Trae el certificado?");
  });

  it("con comprobaciones, la acción requerida lleva las preguntas votadas en no aunque ninguna corrida respondiera igual", () => {
    const fallanEn = (id: string, fallas: string[]): SalidaEvaluador => {
      const salida = corrida(id, { X: "parcial" });
      salida.resultados[0].comprobaciones = ["X.1", "X.2", "X.3"].map((c) => ({
        id: c,
        respuesta: fallas.includes(c) ? "no" : "si",
        evidencia: `${c} en ${id}`,
      }));
      salida.resultados[0].accionRequerida = `acción de ${id}`;
      return salida;
    };
    const preguntas = { "X.1": "¿Uno?", "X.2": "¿Dos?", "X.3": "¿Tres?" };
    const [x] = consolidarCorridas(
      [fallanEn("a", ["X.1", "X.2"]), fallanEn("b", ["X.2", "X.3"]), fallanEn("c", ["X.1", "X.3"])],
      preguntas,
    ).resultados;

    expect(x.comprobaciones.map((c) => c.respuesta)).toEqual(["no", "no", "no"]);
    expect(x.veredicto).toBe("no_cumple");
    expect(x.accionRequerida).toBe("Aportar o completar: ¿Uno? ¿Dos? ¿Tres?");
  });
});
