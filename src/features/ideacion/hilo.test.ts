import { describe, expect, it } from "vitest";
import type { MensajeIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { armarHilo, modoCompositor, resumenTrabajo, type IdeacionHilo, type ItemHilo } from "./hilo";
import { PREGUNTA_NOTA } from "./preguntas";

const AHORA = new Date("2026-12-10T17:00:00Z");
const hace = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000);
const YO = "00000000-0000-0000-0000-000000000001";
const OTRA = "00000000-0000-0000-0000-000000000002";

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
  conversacion: [],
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

describe("armarHilo", () => {
  it("cuenta el pedido, el trabajo en curso y qué hace Hugo ahora", () => {
    const items = armarHilo([ideacion({ id: "a", estado: "investigando", indicaciones: "Zona rural" })], YO, AHORA);
    expect(tipos(items)).toEqual(["pedido", "trabajo"]);
    expect(items[0]).toMatchObject({ propio: true, texto: "Zona rural", nueva: false });
    expect(items[1]).toMatchObject({ activo: true, paso: "Hugo investiga el territorio en internet" });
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
        ideacion({ id: "b", estado: "ideando", basadaEn: "a", origen: "revision", indicaciones: "Más dotación" }),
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
  const mensaje = (de: "equipo" | "hugo", texto: string, minutos: number, ajuste: string | null = null) => ({
    id: `${de}-${minutos}`,
    de,
    texto,
    en: hace(minutos).toISOString(),
    autor: de === "equipo" ? YO : null,
    ajuste,
  });

  it("muestra mensajes y revisión por fecha y espera a Hugo si no ha contestado", () => {
    const items = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "aprobada",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          revisadaEn: hace(10),
          conversacion: [mensaje("equipo", "¿De dónde sale la población?", 20), mensaje("hugo", "Del DANE.", 19), mensaje("equipo", "¿Y el costo?", 1)],
        }),
      ],
      YO,
      AHORA,
    );
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "mensaje", "mensaje", "revision", "mensaje", "pensando"]);
    // La respuesta en vivo se suscribe al mensaje que Hugo está contestando.
    expect(items.at(-1)).toMatchObject({ tipo: "pensando", ideacionId: "a", mensajeId: "equipo-1" });
  });

  it("no repite como revisión ni como pedido un ajuste que Hugo lanzó desde el hilo", () => {
    const ajuste = "Enfocar el objetivo general en las sedes rurales";
    const items = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "rechazada",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          revisadaEn: hace(5),
          comentarioRevision: ajuste,
          conversacion: [mensaje("equipo", "Enfócalo en lo rural", 6), mensaje("hugo", "Listo.", 5, ajuste)],
        }),
        // El origen manda, aunque el texto no coincida letra por letra con el ajuste.
        ideacion({ id: "b", estado: "ideando", basadaEn: "a", origen: "hilo", indicaciones: `${ajuste} ` }),
      ],
      YO,
      AHORA,
    );
    expect(tipos(items)).toEqual(["pedido", "trabajo", "resultado", "mensaje", "mensaje", "trabajo"]);
  });

  const edicion = [{ campo: "problema", indice: null, antes: "Antes", despues: "Después" }];
  const conEdicion = (valores: Partial<ReturnType<typeof mensaje>> & { edicion?: MensajeIdea["edicion"]; deshecha?: MensajeIdea["deshecha"] }) => ({
    ...mensaje("hugo", "Cambio el problema.", 4),
    edicion,
    ...valores,
  });
  const delHilo = (items: ItemHilo[]) => items.filter((i): i is Extract<ItemHilo, { tipo: "mensaje" }> => i.tipo === "mensaje");

  it("avisa en el resultado qué cambió Hugo después del dictamen y deja deshacerlo en revisión", () => {
    const items = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "esperando_revision",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          conversacion: [mensaje("equipo", "Reescribe el problema", 5), conEdicion({})],
        }),
      ],
      YO,
      AHORA,
    );
    expect(items.find((i) => i.tipo === "resultado")).toMatchObject({ editados: ["Problema central"] });
    expect(delHilo(items).at(-1)).toMatchObject({ deshacible: true, deshecha: null, vigente: true });
  });

  it("no cuenta como editado lo que se deshizo y marca quién lo deshizo", () => {
    const items = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "esperando_revision",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          conversacion: [mensaje("equipo", "Reescribe el problema", 5), conEdicion({ deshecha: { en: hace(2).toISOString(), por: YO } })],
        }),
      ],
      YO,
      AHORA,
    );
    expect(items.find((i) => i.tipo === "resultado")).toMatchObject({ editados: [] });
    expect(delHilo(items).at(-1)).toMatchObject({ deshacible: false, deshecha: { en: hace(2), propia: true } });
  });

  it("no deja deshacer mientras Hugo contesta, ni en una idea aprobada, y solo la última respuesta queda vigente", () => {
    const contestando = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "esperando_revision",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          conversacion: [mensaje("equipo", "Reescribe el problema", 5), conEdicion({}), mensaje("equipo", "¿Y el costo?", 1)],
        }),
      ],
      YO,
      AHORA,
    );
    expect(delHilo(contestando)[1]).toMatchObject({ deshacible: false, vigente: false });

    const aprobada = armarHilo(
      [
        ideacion({
          id: "a",
          estado: "aprobada",
          perfil: { nombre: "Idea A" } as PerfilIdea,
          validacion: VALIDACION,
          conversacion: [mensaje("equipo", "Reescribe el problema", 5), conEdicion({})],
        }),
        ideacion({ id: "b", estado: "ideando", basadaEn: "a" }),
      ],
      YO,
      AHORA,
    );
    expect(delHilo(aprobada).at(-1)).toMatchObject({ deshacible: false, vigente: false });
  });
});

describe("modoCompositor", () => {
  it("manda a Hugo lo que se escribe sobre una idea propuesta y espera mientras contesta", () => {
    const perfil = { nombre: "Idea" } as PerfilIdea;
    expect(modoCompositor(ideacion({ id: "a", estado: "aprobada", perfil }), true, AHORA)).toBe("conversar");
    const pendiente = [{ id: "m", de: "equipo" as const, texto: "¿?", en: hace(1).toISOString(), autor: YO, ajuste: null }];
    expect(modoCompositor(ideacion({ id: "a", estado: "esperando_revision", perfil, conversacion: pendiente }), true, AHORA)).toBe("pensando");
    const perdido = [{ ...pendiente[0], en: hace(30).toISOString() }];
    expect(modoCompositor(ideacion({ id: "a", estado: "esperando_revision", perfil, conversacion: perdido }), true, AHORA)).toBe("revision");
  });

  it("decide qué hace lo que escribe el equipo", () => {
    expect(modoCompositor(undefined, true, AHORA)).toBe("idear");
    expect(modoCompositor(ideacion({ id: "a", estado: "validando" }), true, AHORA)).toBe("trabajando");
    expect(modoCompositor(ideacion({ id: "a", estado: "validando", updatedAt: hace(90) }), true, AHORA)).toBe("idear");
    expect(modoCompositor(ideacion({ id: "a", estado: "esperando_revision" }), true, AHORA)).toBe("revision");
    expect(modoCompositor(ideacion({ id: "a", estado: "esperando_respuestas", preguntas: [] }), true, AHORA)).toBe("preguntas");
    expect(modoCompositor(ideacion({ id: "a", estado: "aprobada" }), true, AHORA)).toBe("idear");
    expect(modoCompositor(ideacion({ id: "a", estado: "aprobada" }), false, AHORA)).toBe("cerrado");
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
