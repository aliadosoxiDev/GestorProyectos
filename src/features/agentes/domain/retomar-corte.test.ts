import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { mensajesParaRetomar, PEDIDO_RETOMAR } from "./retomar-corte";

const llamada = (id: string, toolName = "generarDocumento") => ({ type: "tool-call" as const, toolCallId: id, toolName, input: {} });
const resultado = (id: string, toolName = "generarDocumento") => ({
  type: "tool-result" as const,
  toolCallId: id,
  toolName,
  output: { type: "json" as const, value: { listo: true } },
});
const pedido: ModelMessage = { role: "user", content: PEDIDO_RETOMAR };

describe("mensajesParaRetomar", () => {
  it("sigue desde el último resultado y descarta lo que quedó a medias", () => {
    const leido: ModelMessage[] = [
      { role: "assistant", content: [llamada("a", "verHojasExcel")] },
      { role: "tool", content: [resultado("a", "verHojasExcel")] },
    ];
    const cortado: ModelMessage = { role: "assistant", content: [{ type: "reasoning", text: "Hmm, la casilla del 14 de diciembre" }] };
    expect(mensajesParaRetomar([...leido, cortado])).toEqual([...leido, pedido]);
  });

  it("conserva el archivo que salió y quita la llamada que quedó sin resultado", () => {
    const hechos: ModelMessage[] = [
      { role: "assistant", content: [{ type: "text", text: "Preparo los dos" }, llamada("carta"), llamada("excel", "generarExcel")] },
      { role: "tool", content: [resultado("carta")] },
    ];
    expect(mensajesParaRetomar(hechos)).toEqual([
      { role: "assistant", content: [{ type: "text", text: "Preparo los dos" }, llamada("carta")] },
      { role: "tool", content: [resultado("carta")] },
      pedido,
    ]);
  });

  it("si se cortó antes de usar una herramienta, solo pide retomar", () => {
    expect(mensajesParaRetomar([{ role: "assistant", content: "Quedó por la mit" }])).toEqual([pedido]);
    expect(mensajesParaRetomar([])).toEqual([pedido]);
  });
});
