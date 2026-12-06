import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { IA_PROVEEDOR: "local" } }));

describe("pasoFinal", () => {
  it("con el worker local quita las herramientas y pide responder", async () => {
    const { pasoFinal, CIERRE } = await import("./paso-final");
    const ajustes = pasoFinal("Eres Hugo.");
    expect(ajustes).toMatchObject({ toolChoice: "none", activeTools: [] });
    expect(ajustes.instructions).toBe(`Eres Hugo.${CIERRE}`);
  });
});
