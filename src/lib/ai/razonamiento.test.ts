import { beforeEach, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ IA_PROVEEDOR: "deepinfra", DEEPINFRA_API_KEY: "prueba", IA_LOCAL_URL: "http://localhost:1/v1" }));
vi.mock("@/env", () => ({ env }));

import { conRazonamientoExplicito, razonamientoFicha } from "./models";

beforeEach(() => {
  env.IA_PROVEEDOR = "deepinfra";
});

it("una llamada que no dice cuánto razonar va sin razonar", () => {
  expect(conRazonamientoExplicito({ model: "m" })).toEqual({ model: "m", reasoning_effort: "none" });
  expect(conRazonamientoExplicito({ reasoning_effort: "medium" })).toEqual({ reasoning_effort: "medium" });
});

it("las fichas van sin razonar solo con DeepSeek", () => {
  expect(razonamientoFicha("high")).toBe("none");
  env.IA_PROVEEDOR = "local";
  expect(razonamientoFicha("high")).toBe("high");
});
