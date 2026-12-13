import { describe, expect, it } from "vitest";
import type { MensajeFase } from "@/db/schema";
import { accionEnCamino, datosDeMensajeFase, filaAMensajeFase, historialParaHugo, pendientesFase, respuestaGuardadaFase } from "./mensajes";

const ahora = new Date("2026-12-13T15:00:00Z");
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();

const mensaje = (de: MensajeFase["de"], extra: Partial<MensajeFase> = {}): MensajeFase => ({
  id: crypto.randomUUID(),
  hiloId: "h1",
  de,
  texto: de === "equipo" ? "¿Qué falta?" : "Falta el CDP.",
  en: hace(1),
  autor: de === "equipo" ? "u1" : null,
  respondeA: null,
  ...extra,
});

describe("filaAMensajeFase y datosDeMensajeFase", () => {
  it("guardan en datos solo lo que no tiene columna y lo recuperan igual", () => {
    const m = mensaje("hugo", {
      opciones: [{ etiqueta: "Evalúa", mensaje: "Evalúa el expediente" }],
      accion: { tipo: "evaluar", indicaciones: null, lanzada: true },
    });
    const datos = datosDeMensajeFase(m);
    expect(datos).toEqual({ opciones: m.opciones, accion: m.accion });
    const fila = { id: m.id, hiloId: m.hiloId, de: m.de, respondeA: null, texto: m.texto, autor: null, datos, createdAt: new Date(m.en) };
    expect(filaAMensajeFase(fila)).toEqual(m);
  });
});

describe("pendientesFase", () => {
  it("toma el último mensaje del equipo de cada hilo mientras Hugo puede estar contestándolo", () => {
    const enH1 = mensaje("equipo", { en: hace(2) });
    const contestado = mensaje("equipo", { hiloId: "h2", en: hace(3) });
    const viejo = mensaje("equipo", { hiloId: "h3", en: hace(30) });
    const pendientes = pendientesFase([contestado, mensaje("hugo", { hiloId: "h2", en: hace(2) }), viejo, enH1], ahora);
    expect(pendientes).toEqual([enH1]);
  });
});

describe("respuestaGuardadaFase", () => {
  it("encuentra la respuesta de Hugo al mensaje y no cuenta un aviso de error", () => {
    const pregunta = mensaje("equipo");
    const error = mensaje("hugo", { respondeA: pregunta.id, error: true });
    expect(respuestaGuardadaFase([pregunta, error], pregunta.id)).toBeNull();
    const buena = mensaje("hugo", { respondeA: pregunta.id });
    expect(respuestaGuardadaFase([pregunta, buena], pregunta.id)).toBe(buena);
  });
});

describe("historialParaHugo", () => {
  it("le recuerda a Hugo qué acción lanzó y cuál no se pudo lanzar", () => {
    const lanzada = mensaje("hugo", { texto: "Listo.", accion: { tipo: "evaluar", indicaciones: null, lanzada: true } });
    const fallida = mensaje("hugo", {
      texto: "Voy.",
      accion: { tipo: "redactar", indicaciones: "x", lanzada: false, motivo: "Hugo ya está redactando" },
    });
    const [a, b] = historialParaHugo([lanzada, fallida]);
    expect(a.texto).toContain("lanzó la evaluación del expediente");
    expect(b.texto).toContain("no se lanzó: Hugo ya está redactando");
  });
});

describe("accionEnCamino", () => {
  it("sigue esperando una acción sin lanzar hasta dos minutos", () => {
    const lista = mensaje("hugo", { en: hace(1), accion: { tipo: "armar_presupuesto", indicaciones: null, lanzada: null } });
    expect(accionEnCamino([lista], ahora)).toBe(true);
    expect(accionEnCamino([{ ...lista, en: hace(5) }], ahora)).toBe(false);
    expect(accionEnCamino([{ ...lista, accion: { ...lista.accion!, lanzada: true } }], ahora)).toBe(false);
  });
});
