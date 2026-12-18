import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { Output } from "ai";
import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { generarIdea, presupuestoIdeacion } from "./generacion";

const { env, presupuesto } = vi.hoisted(() => ({
  env: { IA_PROVEEDOR: "local" }, presupuesto: { maxTokens: 629_145 },
}));
vi.mock("@/env", () => ({ env }));
vi.mock("@/lib/ai/models", () => ({ presupuestoExpediente: async () => presupuesto }));
beforeEach(() => {
  env.IA_PROVEEDOR = "local";
  presupuesto.maxTokens = 629_145;
});

it("limita solo el contexto local y respeta ventanas pequeñas", async () => {
  expect((await presupuestoIdeacion()).maxTokens).toBe(120_000);
  env.IA_PROVEEDOR = "deepinfra";
  expect(await presupuestoIdeacion()).toBe(presupuesto);
  env.IA_PROVEEDOR = "local";
  presupuesto.maxTokens = 30_000;
  expect((await presupuestoIdeacion()).maxTokens).toBe(30_000);
});

function opciones(fetch: typeof globalThis.fetch) {
  const proveedor = createOpenAICompatible({
    name: "local", baseURL: "http://localhost/v1", fetch, supportsStructuredOutputs: true, includeUsage: true,
  });
  return {
    model: proveedor("prueba"),
    messages: [{ role: "user" as const, content: "Valida" }],
    output: Output.object({ schema: z.object({ pasa: z.boolean() }) }),
  };
}

it("reúne y valida el JSON del flujo local y conserva el consumo", async () => {
  const resultado = await generarIdea(opciones(async (_, init) => {
    expect(JSON.parse(String(init?.body)).stream).toBe(true);
    const eventos = [
      { choices: [{ index: 0, delta: { content: '{"pasa":' }, finish_reason: null }] },
      { choices: [{ index: 0, delta: { content: "true}" }, finish_reason: "stop" }] },
      { choices: [], usage: { prompt_tokens: 42, completion_tokens: 4, total_tokens: 46 } },
    ];
    return new Response(eventos.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("") + "data: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } });
  }));
  expect(resultado.output).toEqual({ pasa: true });
  expect(resultado.finishReason).toBe("stop");
  expect(resultado.totalUsage.inputTokens).toBe(42);
});

it("deja el reintento del worker a Inngest", async () => {
  const peticion = vi.fn(async () => new Response("Worker ocupado", { status: 503 }));
  await expect(generarIdea(opciones(peticion))).rejects.toThrow();
  expect(peticion).toHaveBeenCalledTimes(1);
});
