import { describe, expect, it } from "vitest";
import { claveUrl } from "./url";

describe("claveUrl", () => {
  it("ignora fragmento, barra final y mayúsculas del dominio", () => {
    expect(claveUrl("https://DANE.gov.co/censo/#tabla")).toBe(claveUrl("https://dane.gov.co/censo"));
  });
  it("devuelve null si no es URL", () => expect(claveUrl("DANE, censo 2018")).toBeNull());
});
