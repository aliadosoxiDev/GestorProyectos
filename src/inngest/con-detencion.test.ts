import { NonRetriableError } from "inngest";
import { describe, expect, it, vi } from "vitest";
import { conDetencion } from "./con-detencion";

const hastaElCorte = (signal: AbortSignal) =>
  new Promise<never>((_, rechazar) => signal.addEventListener("abort", () => rechazar(new Error("AbortError"))));

describe("conDetencion", () => {
  it("devuelve el resultado si nadie la detiene", async () => {
    expect(await conDetencion(async () => true, async () => "listo")).toBe("listo");
  });

  it("no empieza el trabajo de una corrida que ya se detuvo", async () => {
    const trabajo = vi.fn();
    await expect(conDetencion(async () => false, trabajo)).rejects.toBeInstanceOf(NonRetriableError);
    expect(trabajo).not.toHaveBeenCalled();
  });

  it("corta el trabajo en curso y no deja que se reintente", async () => {
    const sigue = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    await expect(conDetencion(sigue, hastaElCorte, 5)).rejects.toBeInstanceOf(NonRetriableError);
  });

  it("un error propio del trabajo sale igual, y una consulta fallida no lo corta", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sigue = vi.fn().mockResolvedValueOnce(true).mockRejectedValue(new Error("sin base"));
    const falla = new Error("modelo caído");
    const trabajo = async (signal: AbortSignal) => {
      await new Promise((r) => setTimeout(r, 25));
      expect(signal.aborted).toBe(false);
      throw falla;
    };
    await expect(conDetencion(sigue, trabajo, 5)).rejects.toBe(falla);
    aviso.mockRestore();
  });
});
