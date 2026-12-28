import { describe, expect, it } from "vitest";
import { destinoInterno } from "./destino-interno";

describe("destinoInterno", () => {
  it("conserva una ruta del sitio con su consulta", () => {
    expect(destinoInterno("/conectar?authorization_id=abc")).toBe("/conectar?authorization_id=abc");
  });

  it.each(["https://otro.com", "//otro.com", "/\\otro.com", "/\t/otro.com", "javascript:alert(1)", "conectar", "", null, undefined])("manda %j al inicio", (ruta) => {
    expect(destinoInterno(ruta)).toBe("/");
  });
});
