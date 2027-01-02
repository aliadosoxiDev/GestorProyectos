import { MockLanguageModelV4 } from "ai/test";
import { simulateReadableStream, tool } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const m = vi.hoisted(() => ({ modeloElegido: vi.fn(), subirArchivo: vi.fn(), herramientaCodigo: vi.fn() }));

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ subirArchivo: m.subirArchivo, descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn() }));
vi.mock("@/lib/documentos/compilador-latex", () => ({ despertarCompilador: vi.fn() }));
vi.mock("@/lib/codigo/ejecutor", () => ({ hayEjecutorCodigo: () => true }));
vi.mock("./adjuntos-del-turno", () => ({ adjuntosDelTurno: async () => ({ mensaje: null, texto: "", herramientas: {}, documentos: [], leidosDelExpediente: new Set() }) }));
vi.mock("@/lib/ai/models", () => ({ modeloVeImagenes: async () => true, CACHE: undefined, opcionesAnthropic: () => undefined, busquedaWeb: () => ({ registro: { fuentes: new Map() }, herramientas: {}, conBusquedaWeb: true, local: null }) }));
vi.mock("@/features/conversaciones/server/modelo-elegido", () => ({ modeloElegido: m.modeloElegido }));
vi.mock("@/features/conversaciones/server/memoria", () => ({ REGLAS_MEMORIA: "", contextoMemoria: async () => ({ texto: "", resumen: "", buscarHilos: {} }) }));
vi.mock("@/features/alcance/server/texto-alcance", () => ({ REGLA_ALCANCE: "", contextoAlcance: async () => "" }));
vi.mock("@/features/alcance/server/cotejar-con-alcance", () => ({ cotejarConAlcance: () => vi.fn() }));
vi.mock("@/features/alcance/server/herramientas-alcance", () => ({ herramientasAlcance: () => ({}) }));
vi.mock("@/features/referencia/server/herramientas-referencia", () => ({ herramientasReferencia: () => ({}) }));
vi.mock("@/features/expediente/server/herramientas-expediente", () => ({ REGLA_COTIZACION: "", REGLA_CRUCE: "", REGLA_FUENTES: "" }));
vi.mock("@/features/expediente/server/herramienta-drive", () => ({ REGLA_DRIVE: "", herramientaDrive: () => ({}) }));
vi.mock("@/features/expediente/server/herramienta-simulador", () => ({ REGLA_SIMULADOR: "", herramientaSimulador: () => ({}) }));
vi.mock("@/features/expediente/server/herramienta-codigo", () => ({ REGLA_CODIGO: "", RECORDATORIO_CODIGO: "", herramientaCodigo: m.herramientaCodigo }));
vi.mock("@/features/expediente/server/herramienta-cronograma", () => ({ REGLA_CRONOGRAMA: "", herramientasCronograma: () => ({}) }));
vi.mock("@/features/expediente/server/taller-codigo", () => ({ tallerDeCodigo: (opciones: unknown) => opciones }));
vi.mock("@/features/radicacion/server/herramienta-que-falta", () => ({ REGLA_QUE_FALTA: "", herramientaQueFalta: () => ({}) }));
vi.mock("@/features/conversaciones/data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn() }));
// Tiempos cortos, pero con margen: con 150 ms, en un computador ocupado el corte llegaba antes de correr el código.
vi.mock("../domain/tiempo-del-turno", async (original) => ({ ...(await original<typeof import("../domain/tiempo-del-turno")>()), MAX_MS_TRABAJANDO: 700, MAX_MS_CONTESTANDO: 1_600 }));

import { responderEnFase } from "./conversar-fase";

const PROYECTO = "0e1e7000-0000-4000-8000-0000000000a1";
const ARCHIVO = { carpeta: PROYECTO, archivo: "5d2ab346-0000-4000-8000-000000000001-cronograma.xlsx" };
const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };

type Guion = "codigo" | "piensa" | { texto: string; fin?: "stop" | "length" };

/** Un modelo que sigue un guion: corre código, se queda pensando hasta que lo corten o contesta. */
function modeloCon(...guion: Guion[]) {
  let turno = 0;
  return new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      const paso = guion[turno++] ?? "piensa";
      if (paso === "piensa") {
        return {
          stream: new ReadableStream({
            start(control) {
              control.enqueue({ type: "stream-start", warnings: [] });
              abortSignal?.addEventListener("abort", () => control.error(abortSignal.reason));
            },
          }),
        };
      }
      const partes =
        paso === "codigo"
          ? [{ type: "tool-call" as const, toolCallId: `c${turno}`, toolName: "ejecutarCodigo", input: JSON.stringify({ proposito: "correr el cronograma", codigo: "print(1)" }) }]
          : [{ type: "text-start" as const, id: "t" }, { type: "text-delta" as const, id: "t", delta: paso.texto }, { type: "text-end" as const, id: "t" }];
      const fin = paso === "codigo" ? "tool-calls" : (paso.fin ?? "stop");
      return { stream: simulateReadableStream({ chunks: [{ type: "stream-start", warnings: [] }, ...partes, { type: "finish", finishReason: { unified: fin, raw: fin }, usage }] }) };
    },
  });
}

/** Lo que hace ejecutarCodigo en la prueba: devolver el Excel para corregir o entregarlo. */
const conExcel = (como: "devuelto" | "entregado" | "ninguno") =>
  m.herramientaCodigo.mockImplementation(({ agregarDescargas, alDevolver }) =>
    tool({
      inputSchema: z.looseObject({}),
      execute: async () => {
        if (como === "devuelto") alDevolver(async () => agregarDescargas([ARCHIVO], ["La barra quedó corta."]));
        if (como === "entregado") agregarDescargas([ARCHIVO], []);
        return { salida: "15 días hábiles vencen el 23 de junio" };
      },
    }),
  );

const responder = (modelo: MockLanguageModelV4, abortSignal?: AbortSignal) => {
  m.modeloElegido.mockResolvedValue({ id: "prueba", modelo, esfuerzo: "high", esfuerzoMinimo: "low" });
  return responderEnFase({
    fase: "ideacion", hiloId: "h", proyecto: { id: PROYECTO, modalidad: null } as never, instrucciones: "", contexto: "", herramientas: {}, accion: () => null,
    historial: [{ de: "equipo", texto: "Corre el cronograma" }], expediente: [], abortSignal,
  });
};

describe("un turno que no alcanza a terminar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("entrega el Excel que se había devuelto, con su aviso, y contesta con lo que hizo", async () => {
    conExcel("devuelto");
    const modelo = modeloCon("codigo", "piensa", { texto: "Alcancé a correr las barras. Falta la gerencia." });
    const r = await responder(modelo);
    // Que el Excel sí va lo dice el código: lo último que leyó Hugo es que no se entregó.
    expect(r.texto).toMatch(/^No alcancé a terminar\. Abajo va el Excel con los cambios[^\n]+\n\nAlcancé a correr las barras\./);
    expect(r.texto).toContain("La barra quedó corta.");
    expect(r.texto).toContain(ARCHIVO.archivo);
    expect(r.opciones).toEqual([expect.objectContaining({ etiqueta: "Sigue con lo que faltó" })]);
    expect(r.trabajo.pasos).toHaveLength(1);
    // Al cerrar ve lo que ya había comprobado y no puede usar herramientas.
    const cierre = modelo.doStreamCalls.at(-1)!;
    expect(JSON.stringify(cierre.prompt)).toContain("23 de junio");
    expect(cierre.toolChoice).toEqual({ type: "none" });
  });

  it("si tampoco alcanza a escribir, contesta el código y el archivo llega igual", async () => {
    conExcel("devuelto");
    const r = await responder(modeloCon("codigo", "piensa", "piensa"));
    expect(r.texto).toMatch(/^No alcancé a terminar/);
    expect(r.texto).toContain(ARCHIVO.archivo);
  });

  it("sin archivo, lo dice", async () => {
    conExcel("ninguno");
    expect((await responder(modeloCon("codigo", "piensa", "piensa"))).texto).toContain("ni a dejar un archivo");
  });

  it("con el archivo ya entregado contesta como siempre, sin invitar a seguir", async () => {
    conExcel("entregado");
    const modelo = modeloCon("codigo", "piensa", { texto: "Quedó el cronograma." });
    const r = await responder(modelo);
    expect(r.texto).toMatch(/^Quedó el cronograma\./);
    expect(r.texto).toContain(ARCHIVO.archivo);
    expect(r.opciones).toEqual([]);
    expect(JSON.stringify(modelo.doStreamCalls.at(-1)!.prompt)).toContain("Pasó la revisión");
  });

  it("no pierde el archivo entregado si la respuesta no cabe", async () => {
    conExcel("entregado");
    const largo = { texto: "Una respuesta sin fin", fin: "length" as const };
    const r = await responder(modeloCon("codigo", largo, largo, { texto: "Quedó el cronograma." }));
    expect(r.texto).toContain("Quedó el cronograma.");
    expect(r.texto).toContain(ARCHIVO.archivo);
    expect(r.opciones).toEqual([]);
  });

  it("si el equipo la detiene, no entrega ni contesta", async () => {
    conExcel("devuelto");
    await expect(responder(modeloCon("codigo", "piensa"), AbortSignal.timeout(60))).rejects.toThrow();
  });

  it("un turno normal no cambia", async () => {
    conExcel("entregado");
    const r = await responder(modeloCon("codigo", { texto: "Listo el cronograma." }));
    expect(r.texto).toMatch(/^Listo el cronograma\./);
    expect(r.opciones).toEqual([]);
    expect(r.medicion).toMatchObject({ pasos: 2, alTope: false, tokens: { entrada: 20, salida: 10 } });
  });
});
