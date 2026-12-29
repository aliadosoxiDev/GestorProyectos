import { generateText } from "ai";
import { beforeEach, expect, it, vi } from "vitest";
import { restituirTildes } from "./restituir-tildes";

vi.mock("ai", () => ({ generateText: vi.fn(), Output: { object: vi.fn() } }));
vi.mock("./models", () => ({ modelo: vi.fn(), muestreoDeterminista: () => ({}) }));

const responder = (textos: { n: number; texto: string }[]) => vi.mocked(generateText).mockResolvedValueOnce({ output: { textos } } as never);

beforeEach(() => {
  vi.mocked(generateText).mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("no llama a nadie si el texto está bien escrito", async () => {
  const doc = { titulo: "Diseños del área", para: "externo" };
  expect(await restituirTildes(doc)).toEqual({ valor: doc, sinCorregir: false });
  expect(generateText).not.toHaveBeenCalled();
});

it("corrige lo que falta y respeta los campos omitidos", async () => {
  responder([{ n: 0, texto: "La comparación está lista" }]);
  const r = await restituirTildes({ texto: "La comparacion esta lista", archivo: "la comparacion" }, { omitir: ["archivo"] });
  expect(r).toEqual({ valor: { texto: "La comparación está lista", archivo: "la comparacion" }, sinCorregir: false });
});

it("si el corrector falla, repone las seguras y lo dice", async () => {
  vi.mocked(generateText).mockRejectedValueOnce(new Error("sin servicio"));
  expect(await restituirTildes(["La comparacion esta lista"])).toEqual({ valor: ["La comparación esta lista"], sinCorregir: true });
});

it("si la persona detuvo el turno, no sigue", async () => {
  const corte = new AbortController();
  corte.abort(new Error("detenido"));
  vi.mocked(generateText).mockRejectedValueOnce(new Error("abortado"));
  await expect(restituirTildes(["La comparacion"], { abortSignal: corte.signal })).rejects.toThrow("detenido");
});
