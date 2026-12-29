import { describe, expect, it } from "vitest";
import { accesosDeCarpeta, MAX_ACCESOS } from "./accesos-carpeta";
import { ESTADOS } from "./estados";

const base = { estado: "ideacion" as const, actividadHugo: null, requisitosCumplen: 0, requisitosEvaluables: 0 };
const etiquetas = (p: Parameters<typeof accesosDeCarpeta>[0]) => accesosDeCarpeta(p).map((a) => a.etiqueta);

describe("accesosDeCarpeta", () => {
  it("sin nada pendiente da los accesos de la etapa", () => {
    expect(etiquetas(base)).toEqual(["Idea", "Alcance", "Expediente"]);
    expect(etiquetas({ ...base, estado: "en_formulacion" })).toEqual(["Documento", "MGA", "Radicación"]);
  });

  it("lo que espera al equipo va primero y no repite su carpeta", () => {
    expect(etiquetas({ ...base, actividadHugo: { etapa: "ideacion", estado: "por_revisar" } })).toEqual(["Revisar idea", "Alcance", "Expediente"]);
    expect(etiquetas({ ...base, actividadHugo: { etapa: "ideacion", estado: "esperando_respuesta" } })[0]).toBe("Responder a Hugo");
    expect(accesosDeCarpeta({ ...base, estado: "en_formulacion", actividadHugo: { etapa: "formulacion", estado: "por_revisar" } })[0]).toEqual({
      carpeta: "documento",
      etiqueta: "Revisar documento",
    });
  });

  it("lo que Hugo está trabajando no es un pendiente del equipo", () => {
    expect(etiquetas({ ...base, actividadHugo: { etapa: "ideacion", estado: "trabajando" } })[0]).toBe("Idea");
  });

  it("con evaluación dice cuántos requisitos cumple", () => {
    expect(etiquetas({ ...base, estado: "en_revision", requisitosCumplen: 12, requisitosEvaluables: 30 })).toEqual([
      "Revisar evaluación",
      "Cumple 12 de 30",
      "Presupuesto",
    ]);
  });

  it("nunca pasa del máximo", () => {
    for (const estado of ESTADOS) {
      expect(accesosDeCarpeta({ ...base, estado, requisitosCumplen: 1, requisitosEvaluables: 2 }).length).toBeLessThanOrEqual(MAX_ACCESOS);
    }
  });
});
