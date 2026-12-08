import { NoObjectGeneratedError, type FinishReason } from "ai";
import { describe, expect, it } from "vitest";
import { esRespuestaCortada } from "./respuesta-cortada";

const sinObjeto = (finishReason: FinishReason) =>
  new NoObjectGeneratedError({
    text: '{"capitulos":[{"id":"introduccion","bloq',
    response: { id: "r", timestamp: new Date(0), modelId: "m" },
    usage: {
      inputTokens: 10,
      inputTokenDetails: { noCacheTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
      outputTokens: 32_000,
      outputTokenDetails: { textTokens: 32_000, reasoningTokens: 0 },
      totalTokens: 32_010,
    },
    finishReason,
  });

describe("esRespuestaCortada", () => {
  it("reconoce el JSON cortado por el máximo de salida", () => {
    expect(esRespuestaCortada(sinObjeto("length"))).toBe(true);
  });

  it("no confunde un JSON inválido que terminó bien ni otros errores", () => {
    expect(esRespuestaCortada(sinObjeto("stop"))).toBe(false);
    expect(esRespuestaCortada(new Error("length"))).toBe(false);
    expect(esRespuestaCortada(null)).toBe(false);
  });
});
