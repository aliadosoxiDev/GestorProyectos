import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { pasosDe } from "./pasos";

const mensaje = (parts: unknown[]): UIMessage => ({ id: "1", role: "assistant", parts }) as UIMessage;

describe("pasosDe", () => {
  it("describe búsquedas y lecturas de la biblioteca", () => {
    const pasos = pasosDe(
      mensaje([
        { type: "tool-buscarEnReferencia", toolCallId: "a", state: "output-available", input: { consulta: "autorretencion" }, output: {} },
        {
          type: "tool-leerReferencia",
          toolCallId: "b",
          state: "output-available",
          input: { documento: "manual-operativo-oxi-r" },
          output: { titulo: "Manual Operativo OXI-R" },
        },
        { type: "tool-leerReferencia", toolCallId: "c", state: "input-available", input: { documento: "decreto-1389-2026" } },
        { type: "text", text: "Respuesta" },
      ]),
    );
    expect(pasos).toEqual(['Buscando "autorretencion" en la biblioteca', "Leyendo Manual Operativo OXI-R", "Leyendo decreto-1389-2026"]);
  });

  it("aguanta la entrada a medio llegar", () => {
    expect(pasosDe(mensaje([{ type: "tool-buscarEnReferencia", toolCallId: "a", state: "input-streaming", input: undefined }]))).toEqual([
      "Buscando en la biblioteca",
    ]);
  });

  it("no mira mensajes del usuario", () => {
    expect(pasosDe({ id: "1", role: "user", parts: [{ type: "text", text: "hola" }] })).toEqual([]);
  });
});
