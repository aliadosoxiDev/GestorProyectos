import type { ModelMessage } from "ai";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { IA_PROVEEDOR: "local" } }));

const turno: ModelMessage[] = [
  { role: "user", content: "¿Se puede anticipar el impuesto?" },
  {
    role: "assistant",
    content: [
      { type: "text", text: "Reviso el manual." },
      { type: "tool-call", toolCallId: "1", toolName: "buscarEnReferencia", input: { consulta: "anticipo" } },
    ],
  },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "1",
        toolName: "buscarEnReferencia",
        output: { type: "json", value: { tramos: ["Numeral 4.2"] } },
      },
    ],
  },
];

describe("pasoFinal", () => {
  it("con el worker local quita las herramientas y pide responder", async () => {
    const { pasoFinal, CIERRE } = await import("./paso-final");
    const ajustes = pasoFinal("Eres Hugo.", turno);
    expect(ajustes).toMatchObject({ toolChoice: "none", activeTools: [] });
    expect(ajustes.instructions).toBe(`Eres Hugo.${CIERRE}`);
  });

  it("pasa las consultas a texto plano y termina pidiendo la respuesta", async () => {
    const { consultasComoTexto, PEDIDO_CIERRE } = await import("./paso-final");
    const mensajes = consultasComoTexto(turno);
    expect(mensajes.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(mensajes)).not.toContain("tool-call");
    expect(mensajes[1]!.content).toContain('Consulto buscarEnReferencia con {"consulta":"anticipo"}');
    expect(mensajes[2]!.content).toContain("Numeral 4.2");
    expect(mensajes[2]!.content).toContain(PEDIDO_CIERRE);
  });
});
