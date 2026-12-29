import { simulateReadableStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ guardarMensaje: vi.fn(), respuestaDetenida: vi.fn(), modeloChat: vi.fn() }));
vi.mock("../data/guardar-mensaje", () => ({ guardarMensaje: m.guardarMensaje }));
vi.mock("../data/respuesta-detenida", () => ({ respuestaDetenida: m.respuestaDetenida }));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("./modelo-chat", () => ({ modeloChat: m.modeloChat }));
vi.mock("./cartera", () => ({ herramientasCartera: () => ({}), INSTRUCCIONES_CARTERA: "" }));
vi.mock("@/features/conversaciones/server/generar-documento", () => ({
  documentosDelTurno: () => ({ herramientas: {}, hayDescargas: () => false, disenando: () => false }),
  MAX_SALIDA_CON_DOCUMENTOS: { low: 1000 },
  REGLAS_DOCUMENTOS: "",
}));

const { notaArchivos, responder, soloTexto, turnoChat } = await import("./responder");

const USO = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };

/** Un modelo que escribe una palabra por segundo y respeta la señal de corte. */
function modeloLento() {
  return new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      const stream = simulateReadableStream({
        chunkDelayInMs: 1000,
        chunks: [
          { type: "stream-start" as const, warnings: [] },
          { type: "text-start" as const, id: "t" },
          ...["uno ", "dos ", "tres ", "cuatro ", "cinco "].map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
          { type: "text-end" as const, id: "t" },
          { type: "finish" as const, finishReason: { unified: "stop" as const, raw: undefined }, usage: USO },
        ],
      });
      return { stream: stream.pipeThrough(new TransformStream(), { signal: abortSignal }) };
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  m.modeloChat.mockResolvedValue({ id: "prueba", modelo: modeloLento(), esfuerzo: "low" });
});
afterEach(() => vi.useRealTimers());

async function turno() {
  const { respuesta, terminado } = await responder({
    conversacionId: "c1", preguntaId: "p1", usuarioId: "u1",
    contexto: { role: "user", content: "cartera" },
    mensajes: [{ id: "p1", role: "user", parts: [{ type: "text", text: "¿Qué falta?" }] }],
  });
  // El navegador se va en los dos casos: solo la marca en la base corta la respuesta.
  await respuesta.body?.cancel();
  await vi.advanceTimersByTimeAsync(20_000);
  await terminado;
  const [, mensaje, , preguntaId] = m.guardarMensaje.mock.calls[0];
  return { texto: mensaje.parts.flatMap((p: { type: string; text?: string }) => (p.type === "text" ? [p.text] : [])).join(""), preguntaId };
}

it("si el navegador se va, termina la respuesta y la guarda", async () => {
  m.respuestaDetenida.mockResolvedValue(false);
  expect(await turno()).toEqual({ texto: "uno dos tres cuatro cinco ", preguntaId: "p1" });
});

it("si la persona la detiene, corta el modelo y guarda lo que alcanzó a escribir", async () => {
  m.respuestaDetenida.mockResolvedValueOnce(false).mockResolvedValue(true);
  const { texto, preguntaId } = await turno();
  expect(preguntaId).toBe("p1");
  expect(texto).toContain("uno");
  expect(texto).not.toContain("cinco");
  // El reloj queda apagado: no sigue consultando la base.
  expect(m.respuestaDetenida).toHaveBeenCalledTimes(2);
});

it("los archivos entregados van en una nota y no como enlaces que el modelo pueda imitar", () => {
  const archivo = "11111111-1111-4111-8111-111111111111-ficha.pdf";
  const entregado: UIMessage = {
    id: "m", role: "assistant",
    parts: [
      { type: "tool-generarLatex", toolCallId: "t", state: "output-available", input: {}, output: { archivos: [{ carpeta: "personal", archivo }] } },
      { type: "text", text: `Lista.\n\n[Descargar ficha.pdf](/api/documentos-hugo/personal/${archivo})` },
    ],
  };
  expect(soloTexto(entregado).parts).toEqual([{ type: "text", text: "Lista." }]);
  expect(notaArchivos([entregado])).toContain(`- ${archivo}`);
  expect(notaArchivos([{ id: "p", role: "user", parts: [{ type: "text", text: "Hola" }] }])).toBeNull();
});

it("tiene cuentas e internet, da más pasos a un diseño y contesta antes de que se corte la ruta", async () => {
  let disenando = false;
  const entrada = { contexto: { role: "user" as const, content: "cartera" }, mensajes: [] };
  const { herramientas, opciones } = await turnoChat(entrada, () => disenando);
  expect(herramientas).toHaveProperty("calcular");
  expect(herramientas).toHaveProperty("leer_pagina");
  const paso = (stepNumber: number) => opciones.prepareStep({ stepNumber, messages: [] });
  expect(paso(3)).toEqual({});
  expect(paso(11)).toMatchObject({ toolChoice: "none" });
  disenando = true;
  expect(paso(11)).toEqual({});
  expect(paso(21)).toMatchObject({ toolChoice: "none" });
  await vi.advanceTimersByTimeAsync(231_000);
  expect(paso(3)).toMatchObject({ toolChoice: "none" });
});
