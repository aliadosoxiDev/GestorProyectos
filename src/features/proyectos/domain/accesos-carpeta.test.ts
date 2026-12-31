import { describe, expect, it } from "vitest";
import { accesosDeCarpeta, MAX_ACCESOS, pendienteDelEquipo } from "./accesos-carpeta";
import { ESTADOS } from "./estados";

const base = { estado: "ideacion" as const, esperaHugo: null, requisitosCumplen: 0, requisitosEvaluables: 0 };
const etiquetas = (p: Parameters<typeof accesosDeCarpeta>[0]) => accesosDeCarpeta(p).map((a) => a.etiqueta);

describe("accesosDeCarpeta", () => {
  it("sin nada pendiente da los accesos de la etapa", () => {
    expect(etiquetas(base)).toEqual(["Idea", "Alcance", "Expediente"]);
    expect(etiquetas({ ...base, estado: "en_formulacion" })).toEqual(["Documento", "MGA", "Radicación"]);
  });

  it("no repite la carpeta de lo que espera al equipo, que ya se ve en la carpeta cerrada", () => {
    expect(etiquetas({ ...base, esperaHugo: { etapa: "ideacion", estado: "por_revisar" } })).toEqual(["Alcance", "Expediente"]);
  });

  it("con evaluación dice cuántos requisitos cumple", () => {
    expect(etiquetas({ ...base, estado: "en_revision", requisitosCumplen: 12, requisitosEvaluables: 30 })).toEqual([
      "Cumple 12 de 30",
      "Presupuesto",
      "Expediente",
    ]);
  });

  it("nunca pasa del máximo", () => {
    for (const estado of ESTADOS) {
      expect(accesosDeCarpeta({ ...base, estado, requisitosCumplen: 1, requisitosEvaluables: 2 }).length).toBeLessThanOrEqual(MAX_ACCESOS);
    }
  });
});

describe("pendienteDelEquipo", () => {
  it("lleva a donde se resuelve cada cosa", () => {
    expect(pendienteDelEquipo({ estado: "ideacion", esperaHugo: { etapa: "ideacion", estado: "por_revisar" } })).toEqual({
      carpeta: "idea",
      pieza: "ficha",
      etiqueta: "Revisar idea",
    });
    expect(pendienteDelEquipo({ estado: "ideacion", esperaHugo: { etapa: "ideacion", estado: "esperando_respuesta" } })?.etiqueta).toBe("Responder a Hugo");
    expect(pendienteDelEquipo({ estado: "en_formulacion", esperaHugo: { etapa: "formulacion", estado: "por_revisar" } })).toEqual({
      carpeta: "documento",
      etiqueta: "Revisar documento",
    });
    expect(pendienteDelEquipo({ estado: "en_revision", esperaHugo: null })?.pieza).toBe("revision");
  });
});
