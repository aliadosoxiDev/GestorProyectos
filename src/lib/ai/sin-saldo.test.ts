import { describe, expect, it } from "vitest";
import { esSinSaldo, mensajeSinSaldo } from "./sin-saldo";

describe("esSinSaldo", () => {
  it.each([
    "You need positive balance to do inference. Please add balance manually or setup top-up",
    "Failed after 3 attempts. Last error: You need positive balance to do inference.",
    "Your credit balance is too low to access the Anthropic API.",
    "insufficient_quota",
  ])("reconoce «%s»", (mensaje) => {
    expect(esSinSaldo(new Error(mensaje))).toBe(true);
    expect(esSinSaldo(mensaje)).toBe(true);
  });

  it.each(["Too Many Requests", "invalid status code: 500", "El balance del presupuesto no cuadra"])("no confunde «%s»", (mensaje) => {
    expect(esSinSaldo(new Error(mensaje))).toBe(false);
  });
});

it("solo dice que se avisó si el correo está configurado", () => {
  expect(mensajeSinSaldo(true)).toContain("Ya se le avisa");
  expect(mensajeSinSaldo(false)).toContain("Avísale");
});
