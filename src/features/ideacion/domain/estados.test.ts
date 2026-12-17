import { describe, expect, it } from "vitest";
import type { EstadoIdeacion, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { estadoPasoIdea } from "./estados";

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
