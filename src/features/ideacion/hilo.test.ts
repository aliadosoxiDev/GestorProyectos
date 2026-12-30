import { describe, expect, it } from "vitest";
import type { MensajeHilo, MensajeIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { armarHilo as armarHiloCon, modoCompositor, resumenTrabajo, type HiloActual, type IdeacionHilo, type ItemHilo } from "./hilo";
import { PREGUNTA_NOTA } from "./domain/preguntas";

const AHORA = new Date("2026-12-10T17:00:00Z");
const hace = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000);
const YO = "00000000-0000-0000-0000-000000000001";
const OTRA = "00000000-0000-0000-0000-000000000002";
const PRINCIPAL: HiloActual = { id: "principal", principal: true };
const APARTE: HiloActual = { id: "aparte", principal: false };

const VALIDACION: ValidacionIdea = { pasa: true, resumen: "Pasa", observaciones: [] };

const ideacion = (valores: Partial<IdeacionHilo> & Pick<IdeacionHilo, "id" | "estado">): IdeacionHilo => ({
  proyectoId: "p",
  basadaEn: null,
  origen: "equipo",
  indicaciones: null,
  modelo: null,
  preguntas: null,
  respuestas: [],
  perfil: null,
  validacion: null,
  rondas: 0,
  error: null,
  traza: [],
  hiloId: PRINCIPAL.id,
  documentosOmitidos: [],
  tokensEntrada: 0,
  tokensSalida: 0,
  tokensCacheLectura: 0,
  tokensCacheEscritura: 0,
  busquedasWeb: 0,
  iniciadaPor: YO,
  revisadaPor: null,
  revisadaEn: null,
  comentarioRevision: null,
  finalizadaEn: null,
  createdAt: hace(30),
  updatedAt: hace(1),
  ...valores,
});

const tipos = (items: ItemHilo[]) => items.map((i) => i.tipo);

/** El hilo de todas las corridas y mensajes, salvo que se diga otro. */
function armarHilo(ideaciones: IdeacionHilo[], usuarioId: string, ahora: Date, mensajes: MensajeHilo[] = [], hilo: HiloActual = PRINCIPAL) {
  return armarHiloCon({ ideaciones, mensajes, hilo, usuarioId, ahora });
}

describe("armarHilo", () => {
  it("cuenta el pedido, el trabajo en curso y qué hace Hugo ahora", () => {
    const items = armarHilo([ideacion({ id: "a", estado: "investigando", indicaciones: "Zona rural" })], YO, AHORA);
    expect(tipos(items)).toEqual(["pedido", "trabajo"]);
    expect(items[0]).toMatchObject({ propio: true, texto: "Zona rural", nueva: false });
    expect(items[1]).toMatchObject({ activo: true, paso: "Hugo investiga el territorio en internet" });
  });

  it("no repite como revisión lo que ya dice el pedido de la versión nueva, y dice si la escribió Claude", () => {
    const perfil = { nombre: "Idea" } as PerfilIdea;
    const rechazada = ideacion({ id: "a", estado: "rechazada", perfil, validacion: VALIDACION, comentarioRevision: "Más corta", revisadaEn: hace(10), revisadaPor: YO });
    const nueva = ideacion({ id: "b", estado: "esperando_revision", basadaEn: "a", indicaciones: "Idea escrita en Claude. Más corta", modelo: "claude-conector", perfil, validacion: VALIDACION, createdAt: hace(9) });
    const items = armarHilo([rechazada, nueva], YO, AHORA);
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "pedido", "trabajo", "resultado"]);
    expect(items.flatMap((i) => (i.tipo === "resultado" ? [i.enClaude] : []))).toEqual([false, true]);
    // Si la nueva se ideó en otro hilo, aquí la revisión es lo único que cuenta el ajuste.
    expect(tipos(armarHilo([rechazada, { ...nueva, hiloId: APARTE.id }], YO, AHORA))).toEqual(["pedido", "trabajo", "resultado", "revision"]);
  });

  it("no repite como pedido los ajustes que ya se ven en la revisión anterior", () => {
    const items = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "rechazada",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          revisadaEn: hace(10),
          revisadaPor: OTRA,
          comentarioRevision: "Más dotación",
        }),
        ideacion({ id: "b", estado: "ideando", basadaEn: "a", origen: "revision", indicaciones: "Más dotación", createdAt: hace(9) }),
      ],
      YO,
      AHORA,
    );
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "revision", "trabajo"]);
    expect(items[3]).toMatchObject({ aprobada: false, comentario: "Más dotación", propio: false });
  });

  it("deja las preguntas abiertas mientras esperan y muestra lo respondido después", () => {
    const preguntas = [{ id: "p1", pregunta: "¿Rural o urbana?", porQue: "", opciones: [] }];
    const abierta = armarHilo([ideacion({ id: "a", estado: "esperando_respuestas", preguntas })], YO, AHORA);
    expect(abierta.find((i) => i.tipo === "preguntas")).toMatchObject({ respuestas: null });

    const respondida = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "ideando",
          preguntas,
          respuestas: [
            { pregunta: "Heredada", respuesta: "x" },
            { pregunta: "¿Rural o urbana?", respuesta: "Rural" },
            { pregunta: PREGUNTA_NOTA, respuesta: "Prioriza sedes" },
          ],
        }),
      ],
      YO,
      AHORA,
    );
    expect(respondida.find((i) => i.tipo === "preguntas")).toMatchObject({
      respuestas: [
        { pregunta: "¿Rural o urbana?", respuesta: "Rural" },
        { pregunta: PREGUNTA_NOTA, respuesta: "Prioriza sedes" },
      ],
    });
  });

  it("da por detenida una corrida que no avanza hace más de una hora", () => {
    const items = armarHilo([ideacion({ id: "a", estado: "ideando", updatedAt: hace(90) })], YO, AHORA);
    expect(items.at(-1)).toMatchObject({ tipo: "error", detenida: true });
    expect(items.find((i) => i.tipo === "trabajo")).toMatchObject({ activo: false });
  });
});

describe("conversación sobre la idea", () => {
  const mensaje = (
    de: "equipo" | "hugo",
    texto: string,
    minutos: number,
    { ajuste = null, ideacionId = "a", hiloId = PRINCIPAL.id! }: { ajuste?: string | null; ideacionId?: string; hiloId?: string } = {},
  ): MensajeHilo => ({
    id: `${de}-${hiloId}-${minutos}`,
    de,
    texto,
    en: hace(minutos).toISOString(),
    autor: de === "equipo" ? YO : null,
    ajuste,
    hiloId,
    ideacionId,
  });
  const propuesta = (valores: Partial<IdeacionHilo> = {}) =>
    ideacion({ id: "a", estado: "esperando_revision", perfil: { nombre: "Idea A" } as PerfilIdea, validacion: VALIDACION, ...valores });

  it("muestra mensajes y revisión por fecha y espera a Hugo si no ha contestado", () => {
    const items = armarHilo([propuesta({ estado: "aprobada", revisadaEn: hace(10) })], YO, AHORA, [
      mensaje("equipo", "¿De dónde sale la población?", 20),
      mensaje("hugo", "Del DANE.", 19),
      mensaje("equipo", "¿Y el costo?", 1),
    ]);
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "mensaje", "mensaje", "revision", "mensaje", "pensando"]);
    // La respuesta en vivo se suscribe al mensaje que Hugo está contestando.
    expect(items.at(-1)).toMatchObject({ tipo: "pensando", ideacionId: "a", mensajeId: "equipo-principal-1" });
  });

  it("no repite como revisión ni como pedido un ajuste que Hugo lanzó desde el hilo", () => {
    const ajuste = "Enfocar el objetivo general en las sedes rurales";
    const items = armarHilo(
      [
        propuesta({ estado: "rechazada", revisadaEn: hace(5), comentarioRevision: ajuste, createdAt: hace(30) }),
        // El origen manda, aunque el texto no coincida letra por letra con el ajuste.
        ideacion({ id: "b", estado: "ideando", basadaEn: "a", origen: "hilo", indicaciones: `${ajuste} `, createdAt: hace(4) }),
      ],
      YO,
      AHORA,
      [mensaje("equipo", "Enfócalo en lo rural", 6), mensaje("hugo", "Listo.", 5, { ajuste })],
    );
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "mensaje", "mensaje", "trabajo"]);
  });

  const edicion = [{ campo: "problema", indice: null, antes: "Antes", despues: "Después" }];
  const conEdicion = (valores: Partial<MensajeHilo> = {}): MensajeHilo => ({
    ...mensaje("hugo", "Cambio el problema.", 4),
    edicion,
    ...valores,
  });
  const delHilo = (items: ItemHilo[]) => items.filter((i): i is Extract<ItemHilo, { tipo: "mensaje" }> => i.tipo === "mensaje");

  it("avisa en el resultado qué cambió Hugo después del dictamen y deja deshacerlo en revisión", () => {
    const items = armarHilo([propuesta()], YO, AHORA, [mensaje("equipo", "Reescribe el problema", 5), conEdicion()]);
    expect(items.find((i) => i.tipo === "resultado")).toMatchObject({ editados: ["Problema central"] });
    expect(delHilo(items).at(-1)).toMatchObject({ deshacible: true, deshecha: null, vigente: true });
  });

  it("no cuenta como editado lo que se deshizo y marca quién lo deshizo", () => {
    const items = armarHilo([propuesta()], YO, AHORA, [
      mensaje("equipo", "Reescribe el problema", 5),
      conEdicion({ deshecha: { en: hace(2).toISOString(), por: YO } }),
    ]);
    expect(items.find((i) => i.tipo === "resultado")).toMatchObject({ editados: [] });
    expect(delHilo(items).at(-1)).toMatchObject({ deshacible: false, deshecha: { en: hace(2), propia: true } });
  });

  it("no deja deshacer mientras Hugo contesta, ni en una idea aprobada, y solo la última respuesta queda vigente", () => {
    const contestando = armarHilo([propuesta()], YO, AHORA, [
      mensaje("equipo", "Reescribe el problema", 5),
      conEdicion(),
      mensaje("equipo", "¿Y el costo?", 1),
    ]);
    expect(delHilo(contestando)[1]).toMatchObject({ deshacible: false, vigente: false });

    const aprobada = armarHilo(
      [propuesta({ estado: "aprobada", createdAt: hace(30) }), ideacion({ id: "b", estado: "ideando", basadaEn: "a", createdAt: hace(3) })],
      YO,
      AHORA,
      [mensaje("equipo", "Reescribe el problema", 5), conEdicion()],
    );
    expect(delHilo(aprobada).at(-1)).toMatchObject({ deshacible: false, vigente: false });
  });

  it("solo muestra las corridas y los mensajes de su hilo", () => {
    const mensajes = [mensaje("equipo", "Pregunta principal", 8), mensaje("equipo", "Pregunta aparte", 6, { hiloId: APARTE.id! })];
    const aparte = armarHilo([propuesta()], YO, AHORA, mensajes, APARTE);
    expect(tipos(aparte)).toEqual(["mensaje", "pensando"]);
    expect(delHilo(aparte)[0].mensaje.texto).toBe("Pregunta aparte");

    // Una corrida sin hilo se ve en el principal.
    const principal = armarHilo([propuesta({ hiloId: null })], YO, AHORA, mensajes);
    expect(tipos(principal)).toEqual(["pedido", "trabajo", "resultado", "mensaje", "pensando"]);
  });

  it("no deja deshacer mientras Hugo contesta en otro hilo", () => {
    const items = armarHilo([propuesta()], YO, AHORA, [
      mensaje("equipo", "Reescribe el problema", 5),
      conEdicion(),
      mensaje("equipo", "¿Y el costo?", 1, { hiloId: APARTE.id! }),
    ]);
    expect(delHilo(items).at(-1)).toMatchObject({ deshacible: false, vigente: true });
  });

  it("marca cuándo la conversación pasa a una versión ideada en otro hilo", () => {
    const items = armarHilo(
      [propuesta({ estado: "rechazada", createdAt: hace(40) }), propuesta({ id: "b", basadaEn: "a", origen: "hilo", perfil: { nombre: "Idea B" } as PerfilIdea, createdAt: hace(20) })],
      YO,
      AHORA,
      [
        mensaje("equipo", "Sobre la A", 30, { hiloId: APARTE.id! }),
        mensaje("hugo", "Respondo sobre la A", 29, { hiloId: APARTE.id! }),
        mensaje("equipo", "Sobre la B", 10, { hiloId: APARTE.id!, ideacionId: "b" }),
      ],
      APARTE,
    );
    expect(tipos(items)).toEqual(["mensaje", "mensaje", "version", "mensaje", "pensando"]);
    expect(items[2]).toMatchObject({ nombre: "Idea B" });
  });
});

describe("modoCompositor", () => {
  const perfil = { nombre: "Idea" } as PerfilIdea;
  const modo = (ultima: IdeacionHilo | undefined, editable = true, mensajes: MensajeIdea[] = [], hilo: HiloActual = PRINCIPAL) =>
    modoCompositor({ ultima, mensajes, hilo, editable, ahora: AHORA });

  it("manda a Hugo lo que se escribe sobre una idea propuesta y espera mientras contesta", () => {
    expect(modo(ideacion({ id: "a", estado: "aprobada", perfil }))).toBe("conversar");
    const pendiente = [{ id: "m", de: "equipo" as const, texto: "¿?", en: hace(1).toISOString(), autor: YO, ajuste: null }];
    expect(modo(ideacion({ id: "a", estado: "esperando_revision", perfil }), true, pendiente)).toBe("pensando");
    const perdido = [{ ...pendiente[0], en: hace(30).toISOString() }];
    expect(modo(ideacion({ id: "a", estado: "esperando_revision", perfil }), true, perdido)).toBe("revision");
  });

  it("decide qué hace lo que escribe el equipo", () => {
    expect(modo(undefined)).toBe("idear");
    expect(modo(ideacion({ id: "a", estado: "validando" }))).toBe("trabajando");
    expect(modo(ideacion({ id: "a", estado: "validando", updatedAt: hace(90) }))).toBe("idear");
    expect(modo(ideacion({ id: "a", estado: "esperando_revision" }))).toBe("revision");
    expect(modo(ideacion({ id: "a", estado: "esperando_respuestas", preguntas: [] }))).toBe("preguntas");
    expect(modo(ideacion({ id: "a", estado: "aprobada" }))).toBe("idear");
    expect(modo(ideacion({ id: "a", estado: "aprobada" }), false)).toBe("cerrado");
  });

  it("antes de idear, espera mientras Hugo contesta una pregunta", () => {
    const pendiente = [{ id: "m", de: "equipo" as const, texto: "¿Qué trae el expediente?", en: hace(1).toISOString(), autor: YO, ajuste: null }];
    expect(modo(undefined, true, pendiente)).toBe("pensando");
    expect(modo(ideacion({ id: "a", estado: "fallida" }), true, pendiente)).toBe("pensando");
  });

  it("manda a responder las preguntas en el hilo donde Hugo las hizo", () => {
    const preguntando = ideacion({ id: "a", estado: "esperando_respuestas", preguntas: [] });
    expect(modo(preguntando, true, [], APARTE)).toBe("preguntas_en_otro_hilo");
    expect(modo({ ...preguntando, hiloId: APARTE.id }, true, [], APARTE)).toBe("preguntas");
  });
});

describe("resumenTrabajo", () => {
  it("resume la traza en una línea", () => {
    const en = AHORA.toISOString();
    const [, trabajo] = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "esperando_revision",
          traza: [
            { tipo: "investigacion", en, consultas: ["a", "b"], paginas: [], hallazgos: true },
            { tipo: "lectura", en, ronda: 1, documentos: ["Ficha.pdf"], referencia: ["Manual"], omitidos: [] },
            { tipo: "validacion", en, ronda: 1, pasa: true, resumen: "", altas: 0, observaciones: 0 },
          ],
        }),
      ],
      YO,
      AHORA,
    );
    expect(resumenTrabajo(trabajo as Extract<ItemHilo, { tipo: "trabajo" }>)).toBe("2 búsquedas, 2 documentos y 1 validación");
  });

  it("dice cuando un ajuste reusó la investigación anterior", () => {
    const [, trabajo] = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "validando",
          traza: [{ tipo: "investigacion", en: AHORA.toISOString(), consultas: [], paginas: [], hallazgos: true, reutilizada: true }],
        }),
      ],
      YO,
      AHORA,
    );
    expect(resumenTrabajo(trabajo as Extract<ItemHilo, { tipo: "trabajo" }>)).toBe("investigación anterior");
  });

  it("usa los totales en corridas sin traza", () => {
    const [, trabajo] = armarHilo(
      [ideacion({ id: "a", estado: "esperando_revision", busquedasWeb: 5, rondas: 2, validacion: VALIDACION })],
      YO,
      AHORA,
    );
    expect(resumenTrabajo(trabajo as Extract<ItemHilo, { tipo: "trabajo" }>)).toBe("5 búsquedas y 2 validaciones");
  });
});
