import { tool, type ToolSet } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { controlarHerramientas } from "./control-herramientas";

const hacer = vi.fn();
const armar = (opciones?: Parameters<typeof controlarHerramientas>[1]) => {
  const con: ToolSet = {
    leer: tool({ inputSchema: z.object({}).loose(), execute: async (entrada, { abortSignal }) => hacer(entrada, abortSignal) }),
    otra: tool({ inputSchema: z.object({}), execute: async () => ({ ok: true }) }),
  };
  const lista = controlarHerramientas(con, opciones);
  return (nombre: string, entrada: unknown = {}, abortSignal?: AbortSignal) => lista[nombre].execute!(entrada as never, { toolCallId: "1", messages: [], abortSignal } as never);
};

beforeEach(() => {
  hacer.mockReset().mockResolvedValue({ texto: "hola" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("controlarHerramientas", () => {
  it("devuelve lo mismo que la herramienta y avisa cada llamada", async () => {
    const alLlamar = vi.fn();
    expect(await armar({ alLlamar })("leer", { a: 1 })).toEqual({ texto: "hola" });
    expect(alLlamar).toHaveBeenCalledWith({ toolName: "leer", input: { a: 1 }, output: { texto: "hola" } });
  });

  it("avisa desde la tercera llamada seguida igual, sin importar el orden de los campos", async () => {
    const llamar = armar();
    expect(await llamar("leer", { a: 1, b: 2 })).not.toHaveProperty("avisoControl");
    expect(await llamar("leer", { b: 2, a: 1 })).not.toHaveProperty("avisoControl");
    expect(await llamar("leer", { a: 1, b: 2 })).toMatchObject({ texto: "hola", avisoControl: expect.stringContaining("3 llamadas seguidas") });
    await llamar("otra");
    expect(await llamar("leer", { a: 1, b: 2 })).not.toHaveProperty("avisoControl");
  });

  it("avisa al tercer fallo seguido de una herramienta, y un acierto lo reinicia", async () => {
    hacer.mockResolvedValue({ error: "no" });
    const llamar = armar();
    await llamar("leer", { n: 1 });
    await llamar("otra");
    await llamar("leer", { n: 2 });
    expect(await llamar("leer", { n: 3 })).toMatchObject({ error: "no", avisoControl: expect.stringContaining("3 fallos seguidos") });
    hacer.mockResolvedValueOnce({ texto: "ya" });
    expect(await llamar("leer", { n: 4 })).toEqual({ texto: "ya" });
    expect(await llamar("leer", { n: 5 })).toEqual({ error: "no" });
  });

  it("una excepción llega como un error que dice qué hacer, sin el detalle interno", async () => {
    hacer.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1"));
    const salida = await armar()("leer");
    expect(salida).toEqual({ error: expect.stringContaining("Intenta una vez más") });
    expect(JSON.stringify(salida)).not.toContain("ECONNREFUSED");
  });

  it("corta la que se demora y le pasa la señal", async () => {
    let senal: AbortSignal | undefined;
    hacer.mockImplementation((_, s) => {
      senal = s;
      return new Promise(() => {});
    });
    expect(await armar({ limiteMs: 20 })("leer")).toMatchObject({ error: expect.stringContaining("se cortó") });
    expect(senal?.aborted).toBe(true);
  });

  it("si la persona detuvo la respuesta, el turno se corta", async () => {
    const corte = new AbortController();
    hacer.mockImplementation(async () => {
      corte.abort();
      throw new Error("detenida");
    });
    await expect(armar()("leer", {}, corte.signal)).rejects.toThrow("detenida");
  });
});
