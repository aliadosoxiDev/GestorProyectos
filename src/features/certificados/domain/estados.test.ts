import { expect, it } from "vitest";
import { sinTerminar } from "./estados";

it("falta redactar lo que no quedó listo o perdió su Word", () => {
  const documento = { id: "d" };
  expect(sinTerminar({ estado: "fallido", documento: null })).toBe(true);
  expect(sinTerminar({ estado: "fallido", documento })).toBe(true);
  expect(sinTerminar({ estado: "pendiente", documento: null })).toBe(true);
  expect(sinTerminar({ estado: "listo", documento: null })).toBe(true);
  expect(sinTerminar({ estado: "listo", documento })).toBe(false);
});
