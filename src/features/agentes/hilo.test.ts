import { describe, expect, it } from "vitest";
import type { MensajeFase, MensajeHilo } from "@/db/schema";
import type { IdeacionHilo } from "@/features/ideacion/hilo";
import { armarHiloFase, armarHiloProyecto, contestandoEnHilo, mensajesDeHiloFase, modoDelChat, propuestaVigente } from "./hilo";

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

const corrida = (id: string, min: number, extra: Partial<IdeacionHilo> = {}): IdeacionHilo => ({
  id, proyectoId: "p1", estado: "esperando_revision", hiloId: "h1", origen: "equipo", basadaEn: null, iniciadaPor: "u1", indicaciones: "Solo Quinchía",
  createdAt: new Date(hace(min)), updatedAt: new Date(hace(min)), traza: [], rondas: 1, busquedasWeb: 0, respuestas: [], preguntas: null, error: null,
  perfil: { nombre: `Idea ${id}` }, validacion: { pasa: true, resumen: "Bien", observaciones: [] }, revisadaEn: null, revisadaPor: null, comentarioRevision: null,
  ...extra,
} as unknown as IdeacionHilo);

describe("Ideación en el chat común", () => {
  const armar = (ideaciones: IdeacionHilo[], mensajes: MensajeFase[]) =>
    armarHiloProyecto({ ideaciones, mensajesIdea: [], mensajes, hilo: HILO, faseHilo: "ideacion", usuarioId: "u1", ahora });
  const enIdea = (de: MensajeFase["de"], min: number, ideacionId: string | null, extra: Partial<MensajeFase> = {}) =>
    mensaje(de, hace(min), { etapa: "ideacion", ideacionId, ...extra });
  const tipos = (items: ReturnType<typeof armar>) => items.map((i) => (i.origen === "etapa" ? i.etapa : i.item.tipo));

  it("la idea que se confirmó en una tarjeta no se repite como pedido, y lo sugerido antes deja de valer", () => {
    const items = armar([corrida("a", 20, { origen: "hilo" })], [enIdea("equipo", 30, null), enIdea("hugo", 29, null)]);
    expect(tipos(items)).toEqual(["mensaje", "mensaje", "trabajo", "resultado"]);
    const respuesta = items[1];
    expect(respuesta.origen === "fase" && respuesta.item.tipo === "mensaje" && respuesta.item.vigente).toBe(false);
  });

  it("lo último que dijo Hugo sobre la idea sigue vigente", () => {
    const items = armar([corrida("a", 40)], [enIdea("equipo", 30, "a"), enIdea("hugo", 29, "a")]);
    const respuesta = items.at(-1);
    expect(respuesta?.origen === "fase" && respuesta.item.tipo === "mensaje" && respuesta.item.vigente).toBe(true);
  });

  it("no pone en boca de la persona la nota de aprobación que escribió Hugo en la tarjeta", () => {
    const aprobada = { ...corrida("a", 40), estado: "aprobada" as const, revisadaEn: new Date(hace(20)), revisadaPor: "u1", comentarioRevision: "Nota larga" };
    const accion = { tipo: "aprobar_idea" as const, indicaciones: "Nota larga", confirmacion: { por: "u1", en: hace(20) }, lanzada: true };
    const comentario = (chat: MensajeFase[]) =>
      armar([aprobada], chat).flatMap((i) => (i.origen === "idea" && i.item.tipo === "revision" ? [i.item.comentario] : []));
    expect(comentario([enIdea("equipo", 30, "a"), enIdea("hugo", 29, "a", { accion })])).toEqual([null]);
    expect(comentario([])).toEqual(["Nota larga"]);
  });

  it("reconoce la tarjeta que espera confirmación solo si es lo último del chat", () => {
    const accion = { tipo: "aprobar_idea" as const, indicaciones: null, confirmacion: null, lanzada: null };
    const chat = [enIdea("equipo", 30, "a"), enIdea("hugo", 29, "a", { accion })];
    expect(propuestaVigente(armar([corrida("a", 40)], chat))).toBe("aprobar_idea");
    expect(propuestaVigente(armar([corrida("a", 40)], [...chat, enIdea("equipo", 20, "a")]))).toBeNull();
    expect(propuestaVigente([])).toBeNull();
  });

  it("dice que cambió la ficha después del dictamen, aunque se haya cambiado desde otro chat", () => {
    const edicion = [{ tipo: "idea" as const, ideacionId: "a", cambios: [{ campo: "problema" as const, indice: null, antes: "x", despues: "y" }] }];
    const resultado = armar([corrida("a", 40)], [enIdea("hugo", 20, "a", { hiloId: "otro", edicion })]).at(-1);
    expect(resultado?.origen === "idea" && resultado.item.tipo === "resultado" && resultado.item.editados).toHaveLength(1);
  });

  it("marca cuándo se pasa a hablar de una versión ideada en otro chat", () => {
    const items = armar([corrida("a", 60), corrida("b", 40, { hiloId: "otro" })], [enIdea("equipo", 50, "a"), enIdea("equipo", 30, "b")]);
    expect(tipos(items).slice(-3)).toEqual(["mensaje", "version", "mensaje"]);
  });

  it("la corrida de la idea manda sobre el compositor, solo en Ideación", () => {
    const modo = (ultima: IdeacionHilo | undefined, contestando = false, fase: "ideacion" | "estructuracion" = "ideacion") =>
      modoDelChat({ fase, ultima, hilo: HILO, contestando, ahora });
    expect(modo(undefined)).toBe("idear");
    expect(modo(undefined, true)).toBe("pensando");
    expect(modo(corrida("a", 5, { estado: "ideando" }), true)).toBe("trabajando");
    expect(modo(corrida("a", 5))).toBe("revision");
    expect(modo(corrida("a", 5), true)).toBe("pensando");
    expect(modo(corrida("a", 5, { estado: "aprobada" }))).toBe("conversar");
    expect(modo(corrida("a", 5), false, "estructuracion")).toBe("conversar");
    const preguntas = [{ id: "p", pregunta: "¿Cuál?", porQue: "", opciones: [] }] as never;
    expect(modo(corrida("a", 5, { estado: "esperando_respuestas", preguntas }))).toBe("preguntas");
    expect(modo(corrida("a", 5, { estado: "esperando_respuestas", preguntas, hiloId: "otro" }))).toBe("preguntas_en_otro_hilo");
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
