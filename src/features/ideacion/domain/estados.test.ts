import { describe, expect, it } from "vitest";
import type { EstadoIdeacion, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { estadoPasoIdea, ideacionReintentable, pasoEnCurso, sinIdeaPropuesta } from "./estados";

const AHORA = new Date("2026-12-10T17:00:00Z");
const hace = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000);

const ideacion = (estado: EstadoIdeacion, { minutos = 1, completa = true } = {}) => ({
  estado,
  updatedAt: hace(minutos),
  perfil: completa ? ({} as PerfilIdea) : null,
  validacion: completa ? ({} as ValidacionIdea) : null,
});

describe("estadoPasoIdea", () => {
  it("invita a idear si todavía no hay ideación", () => {
    expect(estadoPasoIdea(undefined, AHORA)).toEqual({ estado: "actual", detalle: "Lista para idear" });
  });

  it("muestra el paso en que trabajan los agentes", () => {
    expect(estadoPasoIdea(ideacion("ideando", { completa: false }), AHORA)).toEqual({
      estado: "actual",
      detalle: "Hugo arma el perfil de la idea",
    });
  });

  it("da por vencida una corrida que no avanza hace más de una hora", () => {
    expect(estadoPasoIdea(ideacion("investigando", { minutos: 61, completa: false }), AHORA).estado).toBe("alerta");
  });

  it("no vence la espera de respuestas del equipo", () => {
    expect(estadoPasoIdea(ideacion("esperando_respuestas", { minutos: 600, completa: false }), AHORA)).toEqual({
      estado: "actual",
      detalle: "Hugo tiene preguntas",
    });
  });

  it("marca como fallida una ideación terminada sin perfil o sin validación", () => {
    expect(estadoPasoIdea(ideacion("esperando_revision", { completa: false }), AHORA).detalle).toBe("Falló, intenta de nuevo");
    expect(estadoPasoIdea(ideacion("fallida"), AHORA).estado).toBe("alerta");
  });

  it("distingue revisión pendiente, ajustes solicitados y aprobación", () => {
    expect(estadoPasoIdea(ideacion("esperando_revision"), AHORA)).toEqual({ estado: "actual", detalle: "Espera tu revisión" });
    expect(estadoPasoIdea(ideacion("rechazada"), AHORA)).toEqual({ estado: "alerta", detalle: "Ajustes solicitados" });
    expect(estadoPasoIdea(ideacion("aprobada"), AHORA)).toEqual({ estado: "hecho", detalle: "Aprobada" });
  });
});

describe("pasoEnCurso", () => {
  it("cierra la traza con la lectura mientras el ideador trabaja tras la investigación", () => {
    expect(pasoEnCurso("ideando", 1, [{ tipo: "investigacion" }])).toBe("Lee el expediente y arma el perfil");
  });

  it("distingue el perfil con respuestas, la corrección y la validación", () => {
    expect(pasoEnCurso("ideando", 1, [{ tipo: "investigacion" }, { tipo: "preguntas" }])).toBe("Arma el perfil con las respuestas del equipo");
    expect(pasoEnCurso("ideando", 2, [])).toBe("Corrige el perfil con las observaciones del validador");
    expect(pasoEnCurso("validando", 2, [])).toBe("El validador revisa la versión 2");
  });

  it("no agrega paso si la corrida espera al equipo o terminó", () => {
    expect(pasoEnCurso("esperando_respuestas", 1, [])).toBeNull();
    expect(pasoEnCurso("aprobada", 1, [])).toBeNull();
  });
});

describe("sinIdeaPropuesta", () => {
  const ahora = new Date("2026-12-18T12:00:00Z");
  const con = (estado: EstadoIdeacion, perfil: unknown = null, minutos = 1) => ({ estado, perfil, updatedAt: new Date(ahora.getTime() - minutos * 60_000) });

  it("no hay idea si no se ha ideado, si falló o si la corrida se perdió", () => {
    expect(sinIdeaPropuesta(undefined, ahora)).toBe(true);
    expect(sinIdeaPropuesta(con("fallida"), ahora)).toBe(true);
    expect(sinIdeaPropuesta(con("ideando", null, 90), ahora)).toBe(true);
  });

  it("hay idea en curso o propuesta mientras se idea, se revisa o está aprobada", () => {
    expect(sinIdeaPropuesta(con("ideando"), ahora)).toBe(false);
    expect(sinIdeaPropuesta(con("esperando_revision", {}), ahora)).toBe(false);
    expect(sinIdeaPropuesta(con("aprobada", {}), ahora)).toBe(false);
    expect(sinIdeaPropuesta(con("aprobada"), ahora)).toBe(true);
  });
});

describe("ideacionReintentable", () => {
  const ahora = new Date("2026-12-19T20:00:00Z");
  const haceDosHoras = new Date("2026-12-19T18:00:00Z");
  const haceUnMinuto = new Date("2026-12-19T19:59:00Z");

  it("reintenta una fallida o vencida sin perfil", () => {
    expect(ideacionReintentable({ estado: "fallida", perfil: null, updatedAt: haceUnMinuto }, ahora)).toBe(true);
    expect(ideacionReintentable({ estado: "ideando", perfil: null, updatedAt: haceDosHoras }, ahora)).toBe(true);
  });

  it("no reintenta una que avanza, espera respuestas, ya tiene perfil o no existe", () => {
    expect(ideacionReintentable({ estado: "ideando", perfil: null, updatedAt: haceUnMinuto }, ahora)).toBe(false);
    expect(ideacionReintentable({ estado: "esperando_respuestas", perfil: null, updatedAt: haceDosHoras }, ahora)).toBe(false);
    expect(ideacionReintentable({ estado: "fallida", perfil: {}, updatedAt: haceUnMinuto }, ahora)).toBe(false);
    expect(ideacionReintentable(undefined, ahora)).toBe(false);
  });
});
