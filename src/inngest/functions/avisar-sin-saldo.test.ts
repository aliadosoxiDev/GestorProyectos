import { afterEach, beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ RESEND_API_KEY: "re_x" as string | undefined, CORREO_ALERTAS_REMITENTE: "Hugo <avisos@ejemplo.com>", adminEmails: ["admin@ejemplo.com"] }));
vi.mock("@/env", () => ({ env }));

import { avisarSinSaldoFn, vigilarSinSaldoFn } from "./avisar-sin-saldo";

const step = { run: vi.fn((_id: string, fn: () => unknown) => fn()), sendEvent: vi.fn() };
const correr = (funcion: unknown, data: unknown) => (funcion as { fn: (ctx: unknown) => Promise<unknown> }).fn({ event: { data }, step });
const fetchFalso = vi.fn();

beforeEach(() => {
  env.RESEND_API_KEY = "re_x";
  vi.stubGlobal("fetch", fetchFalso);
  fetchFalso.mockResolvedValue(new Response("{}", { status: 200 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("avisa si un flujo falló por saldo y deja pasar los demás fallos", async () => {
  await correr(vigilarSinSaldoFn, { function_id: "conversar-fase", error: { message: "You need positive balance to do inference." } });
  expect(step.sendEvent).toHaveBeenCalledWith("avisar", expect.objectContaining({ name: "ia/sin-saldo", data: { origen: "conversar-fase" } }));
  step.sendEvent.mockClear();
  await correr(vigilarSinSaldoFn, { function_id: "conversar-fase", error: { message: "invalid status code: 500" } });
  expect(step.sendEvent).not.toHaveBeenCalled();
});

it("le escribe a quienes administran la app", async () => {
  await expect(correr(avisarSinSaldoFn, { origen: "conversar-fase" })).resolves.toEqual({ enviado: true });
  expect(JSON.parse(fetchFalso.mock.calls[0][1].body)).toMatchObject({ from: "Hugo <avisos@ejemplo.com>", to: ["admin@ejemplo.com"] });
});

it("falla si Resend no lo acepta, para que Inngest reintente", async () => {
  fetchFalso.mockResolvedValue(new Response("dominio sin verificar", { status: 403 }));
  await expect(correr(avisarSinSaldoFn, { origen: "x" })).rejects.toThrow("403");
});

it("sin configurar no envía nada", async () => {
  env.RESEND_API_KEY = undefined;
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(correr(avisarSinSaldoFn, { origen: "x" })).resolves.toEqual({ enviado: false });
  expect(fetchFalso).not.toHaveBeenCalled();
});
