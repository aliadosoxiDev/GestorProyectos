import { describe, expect, it } from "vitest";
import { frasesDeTrabajoFase, pasosDeLlamadasFase, resumenTrabajoFase } from "./trabajo";

describe("pasosDeLlamadasFase", () => {
  it("cuenta en orden las herramientas propias y las que comparte con el ideador", () => {
    const pasos = pasosDeLlamadasFase([
      { toolName: "leerDocumentoExpediente", input: { documento: "cdp" }, output: { documento: "CDP 2026.pdf" } },
      { toolName: "buscarEnReferencia", input: { consulta: "certificado de sostenibilidad" } },
      { toolName: "leerRequisitos", input: { codigos: ["R-03"] } },
      { toolName: "sugerirRespuestas", input: { opciones: [] } },
      { toolName: "evaluarExpediente", input: {}, output: { ok: true } },
    ]);
    expect(pasos).toEqual([
      { tipo: "expediente", documento: "CDP 2026.pdf" },
      { tipo: "biblioteca", consulta: "certificado de sostenibilidad" },
      { tipo: "requisitos", codigos: ["R-03"] },
      { tipo: "accion", accion: "evaluar" },
    ]);
  });

  it("no cuenta una acción que la herramienta rechazó", () => {
    expect(pasosDeLlamadasFase([{ toolName: "redactarDocumento", input: {}, output: { error: "Ya está redactando" } }])).toEqual([]);
  });
});

describe("frasesDeTrabajoFase y resumenTrabajoFase", () => {
  it("cuentan lo que hizo Hugo en palabras", () => {
    const trabajo = {
      pasos: [
        { tipo: "capitulo" as const, capitulo: "Justificación" },
        { tipo: "web" as const, consulta: "precio pupitre" },
        { tipo: "accion" as const, accion: "redactar" as const },
      ],
      paginas: [],
    };
    expect(frasesDeTrabajoFase(trabajo)).toEqual([
      "Leyó el capítulo Justificación",
      "Buscó en internet «precio pupitre»",
      "Dejó lista la redacción del documento técnico",
    ]);
    expect(resumenTrabajoFase(trabajo)).toBe("1 capítulo leído y 1 búsqueda en internet");
  });

  it("sin pasos dice que contestó con lo que tenía", () => {
    expect(resumenTrabajoFase({ pasos: [], paginas: [] })).toBe("Contestó con lo que ya tenía");
  });
});
