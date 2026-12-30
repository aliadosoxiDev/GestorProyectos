import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateText } = vi.hoisted(() => ({ generateText: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(), nombreModelo: vi.fn(async () => "deepseek"), opcionesAnthropic: () => ({}) }));
vi.mock("@/lib/ai/restituir-tildes", () => ({ restituirTildes: async (valor: unknown) => ({ valor }) }));

import { GRUPOS } from "../domain/capitulos";
import { redactarGrupo, RespuestaCortadaError } from "./agente-formulador";

const grupo = GRUPOS.find((g) => g.id === "diagnostico")!;
const cap = (id: string, texto: string) => ({ id, bloques: [{ tipo: "parrafo", texto }], apartados: [] });
const respuesta = (...capitulos: unknown[]) => ({ finishReason: "stop", totalUsage: { inputTokens: 10, outputTokens: 1 }, output: { capitulos, vacios: [], nombreCorto: null, duracionMeses: null, arbolProblemas: null, arbolObjetivos: null } });
const redactar = (correccion: Parameters<typeof redactarGrupo>[0]["correccion"] = null) =>
  redactarGrupo({ contexto: { partes: [], omitidos: [], recordatorio: null }, grupo, proyectoId: "p", indicaciones: null, planteamiento: null, anterior: null, correccion, ronda: 1 });
const textos = (r: Awaited<ReturnType<typeof redactar>>) => Object.fromEntries(r.salida.capitulos.map((c) => [c.id, (c.bloques[0] as { texto: string }).texto]));

describe("redactarGrupo", () => {
  beforeEach(() => {
    generateText.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("con todos los capítulos hace una sola llamada", async () => {
    generateText.mockResolvedValueOnce(respuesta(cap("diagnostico", "D"), cap("poblacion", "P")));
    await redactar();
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  it("pide solo el capítulo que falta y suma el consumo", async () => {
    generateText.mockResolvedValueOnce(respuesta(cap("diagnostico", "D"))).mockResolvedValueOnce(respuesta(cap("diagnostico", "Otro"), cap("poblacion", "P")));
    const r = await redactar();
    expect(textos(r)).toEqual({ diagnostico: "D", poblacion: "P" });
    expect(r.usage).toMatchObject({ entrada: 20, salida: 2 });
    const tarea = generateText.mock.calls[1][0].messages[0].content.at(-1).text.split("=== TU TAREA ===")[1];
    expect(tarea).toContain("- poblacion (");
    expect(tarea).not.toContain("- diagnostico (");
  });

  it("una respuesta cortada se pide otra vez, y a la segunda falla", async () => {
    const cortada = { ...respuesta(), finishReason: "length" };
    generateText.mockResolvedValueOnce(cortada).mockResolvedValueOnce(respuesta(cap("diagnostico", "D"), cap("poblacion", "P")));
    expect(textos(await redactar())).toEqual({ diagnostico: "D", poblacion: "P" });
    generateText.mockResolvedValue(cortada);
    await expect(redactar()).rejects.toBeInstanceOf(RespuestaCortadaError);
  });

  it("no pide más si ya no queda tiempo en el paso", async () => {
    const reloj = vi.spyOn(Date, "now").mockReturnValue(0);
    generateText.mockImplementationOnce(async () => {
      reloj.mockReturnValue(200_000);
      return respuesta(cap("diagnostico", "D"));
    });
    expect(textos(await redactar())).toEqual({ diagnostico: "D" });
    expect(generateText).toHaveBeenCalledTimes(1);
    reloj.mockRestore();
  });

  it("si tampoco llega conserva lo escrito y, al corregir, el capítulo de antes", async () => {
    generateText.mockResolvedValueOnce(respuesta(cap("diagnostico", "D"))).mockRejectedValue(new Error("sin red"));
    expect(textos(await redactar())).toEqual({ diagnostico: "D" });
    expect(generateText).toHaveBeenCalledTimes(3);
    generateText.mockReset();
    generateText.mockResolvedValueOnce(respuesta(cap("diagnostico", "D2"))).mockResolvedValue(respuesta());
    const previo = { capitulos: [cap("diagnostico", "D1"), cap("poblacion", "P1")], vacios: [] } as never;
    expect(textos(await redactar({ previo, observaciones: "" }))).toEqual({ diagnostico: "D2", poblacion: "P1" });
  });
});
