import { afterEach, expect, it, vi } from "vitest";
import { compilarPdf, compilarPdfConAvisos } from "./compilador-latex";

vi.mock("@/env", () => ({ env: { LATEX_URL: "http://latex", LATEX_TOKEN: "t" } }));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn().mockResolvedValue(undefined) }));
afterEach(() => vi.unstubAllGlobals());

const pdf = (headers = {}) => new Response("pdf", { headers: { "Content-Type": "application/pdf", ...headers } });

it("espera su turno si el servicio compila otro documento", async () => {
  const pedir = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(pdf());
  vi.stubGlobal("fetch", pedir);
  expect(await compilarPdf({ "documento.tex": "x" })).toHaveLength(3);
  expect(pedir).toHaveBeenCalledTimes(2);
});

it("lee los avisos y acepta un servicio que todavía no los manda", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(pdf({ "X-Latex-Avisos": '["se sale"]' })).mockResolvedValueOnce(pdf()));
  expect((await compilarPdfConAvisos({})).avisos).toEqual(["se sale"]);
  expect((await compilarPdfConAvisos({})).avisos).toEqual([]);
});
