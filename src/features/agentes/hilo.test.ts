import { describe, expect, it } from "vitest";
import type { MensajeFase } from "@/db/schema";
import { armarHiloFase, mensajesDeHiloFase, modoFase } from "./hilo";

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
    expect(modoFase({ mensajes: [pregunta], editable: true, ahora })).toBe("pensando");
  });

  it("un aviso de error no es vigente ni deja opciones", () => {
    const items = armarHiloFase({ mensajes: [mensaje("hugo", hace(1), { error: true })], usuarioId: "u1", ahora });
    expect(items[0].tipo === "mensaje" && items[0].vigente).toBe(false);
  });
});

describe("modoFase y mensajesDeHiloFase", () => {
  it("cierra el compositor fuera de la etapa y deja conversar si nadie espera", () => {
    expect(modoFase({ mensajes: [], editable: false, ahora })).toBe("cerrado");
    expect(modoFase({ mensajes: [mensaje("equipo", hace(30))], editable: true, ahora })).toBe("conversar");
  });

  it("sin hilo no hay mensajes", () => {
    expect(mensajesDeHiloFase([mensaje("equipo", hace(1))], null)).toEqual([]);
  });
});
