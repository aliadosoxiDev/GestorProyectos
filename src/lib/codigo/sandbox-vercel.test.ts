import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@vercel/sandbox", () => ({ Sandbox: { create } }));

import { MAX_RESPUESTA, SandboxNoDisponibleError } from "./sandbox";
import { correrEnVercel } from "./sandbox-vercel";

const microVM = {
  writeFiles: vi.fn(),
  runCommand: vi.fn(),
  readFile: vi.fn(),
  delete: vi.fn(),
};
const opciones = { imagen: "codigo@sha256:abc", limiteMs: 5000 };

beforeEach(() => {
  vi.resetAllMocks();
  create.mockResolvedValue(microVM);
  microVM.runCommand.mockResolvedValue({ exitCode: 0, stderr: async () => "" });
  microVM.readFile.mockResolvedValue(Readable.from([Buffer.from('{"a"'), Buffer.from(":1}")]));
  microVM.delete.mockResolvedValue(undefined);
});

describe("correrEnVercel", () => {
  it("abre la microVM sin red, sin entorno y sin guardar el disco, y la borra", async () => {
    await expect(correrEnVercel("{}", opciones)).resolves.toBe('{"a":1}');
    const pedido = create.mock.calls[0][0];
    expect(pedido).toMatchObject({ image: opciones.imagen, networkPolicy: "deny-all", persistent: false });
    for (const clave of ["env", "ports", "mounts", "credentials", "source"]) expect(pedido).not.toHaveProperty(clave);
    expect(microVM.runCommand.mock.calls[0][0]).not.toHaveProperty("env");
    expect(microVM.runCommand.mock.calls[0][0].args[1]).toMatch(/^exec setpriv .*--bounding-set=-all --no-new-privs .*corredor\.py/);
    expect(microVM.delete).toHaveBeenCalledOnce();
  });

  it("si el corredor falla, avisa y la borra", async () => {
    microVM.runCommand.mockResolvedValue({ exitCode: 137, stderr: async () => "Killed" });
    await expect(correrEnVercel("{}", opciones)).rejects.toThrow(SandboxNoDisponibleError);
    expect(microVM.delete).toHaveBeenCalledOnce();
  });

  it("si Vercel no la crea, es un sandbox no disponible", async () => {
    create.mockRejectedValue(new Error("sin cupo"));
    await expect(correrEnVercel("{}", opciones)).rejects.toThrow(SandboxNoDisponibleError);
  });

  it("si se pasó del límite por minuto, espera y vuelve a intentar", async () => {
    create.mockRejectedValueOnce(Object.assign(new Error("Status code 429 is not ok"), { response: { status: 429 } }));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      await expect(correrEnVercel("{}", { ...opciones, limiteMs: 30_000 })).resolves.toBe('{"a":1}');
    } finally {
      vi.useRealTimers();
    }
    expect(create).toHaveBeenCalledTimes(2);
  }, 10_000);

  it("no lee una respuesta sin fin", async () => {
    const trozo = Buffer.alloc(MAX_RESPUESTA / 3);
    microVM.readFile.mockResolvedValue(Readable.from((function* () { while (true) yield trozo; })()));
    await expect(correrEnVercel("{}", opciones)).rejects.toThrow("demasiados datos");
    expect(microVM.delete).toHaveBeenCalledOnce();
  });

  it("si el equipo cancela, la borra y devuelve ese motivo", async () => {
    const control = new AbortController();
    const motivo = new Error("detenido");
    microVM.runCommand.mockImplementation(async () => {
      control.abort(motivo);
      throw new Error("aborted");
    });
    await expect(correrEnVercel("{}", { ...opciones, cancelar: control.signal })).rejects.toBe(motivo);
    expect(microVM.delete).toHaveBeenCalledOnce();
  });
});
