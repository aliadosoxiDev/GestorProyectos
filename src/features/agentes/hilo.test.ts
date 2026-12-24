import { describe, expect, it } from "vitest";
import type { MensajeFase, MensajeHilo } from "@/db/schema";
import { armarHiloFase, armarHiloProyecto, contestandoEnHilo, mensajesDeHiloFase } from "./hilo";

const ahora = new Date("2026-12-13T15:00:00Z");
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();
const mensaje = (de: MensajeFase["de"], en: string, extra: Partial<MensajeFase> = {}): MensajeFase => ({
  id: crypto.randomUUID(),
  hiloId: "h1",
  de,
  texto: "x",
  en,
  autor: de === "equipo" ? "u1" : null,
  respondeA: null,
  ...extra,
});

describe("armarHiloFase", () => {
  it("marca la última respuesta de Hugo como vigente y lo propio de quien mira", () => {
    const pregunta = mensaje("equipo", hace(3));
    const respuesta = mensaje("hugo", hace(2));
    const items = armarHiloFase({ mensajes: [pregunta, respuesta], usuarioId: "u1", ahora });
    expect(items.map((i) => i.tipo === "mensaje" && [i.propio, i.vigente])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it("agrega a Hugo pensando cuando el último mensaje del equipo espera respuesta", () => {
    const pregunta = mensaje("equipo", hace(1));
    const items = armarHiloFase({ mensajes: [pregunta], usuarioId: "u2", ahora });
    expect(items.at(-1)).toEqual({ tipo: "pensando", id: `${pregunta.id}:pensando`, hiloId: "h1", mensajeId: pregunta.id });
  });

  it("un aviso de error no es vigente ni deja opciones", () => {
    const items = armarHiloFase({ mensajes: [mensaje("hugo", hace(1), { error: true })], usuarioId: "u1", ahora });
    expect(items[0].tipo === "mensaje" && items[0].vigente).toBe(false);
  });
});

const HILO = { id: "h1", principal: true };
const deIdea = (de: MensajeHilo["de"], en: string): MensajeHilo => ({
  id: crypto.randomUUID(), hiloId: "h1", ideacionId: null, de, texto: "idea", en, autor: null, respondeA: null, ajuste: null,
});

describe("armarHiloProyecto", () => {
  const armar = (mensajesIdea: MensajeHilo[], mensajes: MensajeFase[], faseHilo: "ideacion" | "estructuracion" = "ideacion") =>
    armarHiloProyecto({ ideaciones: [], mensajesIdea, mensajes, hilo: HILO, faseHilo, usuarioId: "u1", ahora });

  it("sigue la conversación de Ideación y marca cada cambio de etapa", () => {
    const items = armar(
      [deIdea("equipo", hace(50)), deIdea("hugo", hace(49))],
      [
        mensaje("equipo", hace(40), { etapa: "estructuracion" }),
        mensaje("hugo", hace(39), { etapa: "estructuracion" }),
        mensaje("equipo", hace(1), { etapa: "formulacion" }),
      ],
    );
    expect(items.map((i) => (i.origen === "etapa" ? i.etapa : i.item.tipo))).toEqual([
      "mensaje", "mensaje", "estructuracion", "mensaje", "mensaje", "formulacion", "mensaje", "pensando",
    ]);
  });

  it("si el proyecto volvió a Ideación y avanzó otra vez, respeta el orden", () => {
    const items = armar([deIdea("equipo", hace(50)), deIdea("equipo", hace(30))], [mensaje("hugo", hace(40), { etapa: "estructuracion" }), mensaje("hugo", hace(20), { etapa: "estructuracion" })]);
    expect(items.map((i) => (i.origen === "etapa" ? i.etapa : i.origen))).toEqual(["idea", "estructuracion", "fase", "ideacion", "idea", "estructuracion", "fase"]);
  });

  it("los mensajes de antes de guardar la etapa toman la de su hilo", () => {
    expect(armar([], [mensaje("equipo", hace(40)), mensaje("hugo", hace(39))], "estructuracion").map((i) => i.origen)).toEqual(["fase", "fase"]);
  });
});

describe("contestandoEnHilo y mensajesDeHiloFase", () => {
  it("deja conversar si nadie espera, en cualquier etapa", () => {
    expect(contestandoEnHilo({ mensajesIdea: [], mensajes: [], hilo: HILO, ahora })).toBeNull();
    expect(contestandoEnHilo({ mensajesIdea: [], mensajes: [mensaje("equipo", hace(30))], hilo: HILO, ahora })).toBeNull();
  });

  it("espera lo que se preguntó en Ideación antes de cambiar de etapa", () => {
    const pregunta = deIdea("equipo", hace(1));
    expect(contestandoEnHilo({ mensajesIdea: [pregunta], mensajes: [], hilo: HILO, ahora })).toEqual({ hiloId: "h1", mensajeId: pregunta.id, enIdeacion: true });
    expect(contestandoEnHilo({ mensajesIdea: [deIdea("equipo", hace(3))], mensajes: [mensaje("hugo", hace(1))], hilo: HILO, ahora })).toBeNull();
  });

  it("sin hilo no hay mensajes", () => {
    expect(mensajesDeHiloFase([mensaje("equipo", hace(1))], null)).toEqual([]);
  });
});
