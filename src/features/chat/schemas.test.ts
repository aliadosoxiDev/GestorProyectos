import { describe, expect, it } from "vitest";
import { textoDePregunta, turnoSchema } from "./schemas";

const base = {
  conversacionId: "2b1c1f0e-8a4d-4d7b-9a51-6f0e3c2d1a00",
  mensaje: { id: "abc", role: "user", parts: [{ type: "text", text: "¿Qué valor tiene el proyecto?" }] },
};

describe("turnoSchema", () => {
  it("acepta una pregunta de texto", () => {
    expect(turnoSchema.safeParse(base).success).toBe(true);
  });

  it("rechaza un mensaje que no es de la persona", () => {
    expect(turnoSchema.safeParse({ ...base, mensaje: { ...base.mensaje, role: "assistant" } }).success).toBe(false);
  });

  it("rechaza un id de conversación que no es UUID", () => {
    expect(turnoSchema.safeParse({ ...base, conversacionId: "otro" }).success).toBe(false);
  });
});

describe("textoDePregunta", () => {
  it("une las partes de texto e ignora las demás", () => {
    expect(
      textoDePregunta([
        { type: "text", text: " Hola " },
        { type: "file", url: "x" },
        { type: "text", text: "¿y el presupuesto?" },
      ]),
    ).toBe("Hola \n¿y el presupuesto?");
  });
});
