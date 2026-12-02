import { describe, expect, it } from "vitest";
import { esRutaPublica } from "./rutas-publicas";

describe("esRutaPublica", () => {
  it("acepta los prefijos y lo que cuelga de ellos", () => {
    expect(esRutaPublica("/login")).toBe(true);
    expect(esRutaPublica("/login/registro")).toBe(true);
    expect(esRutaPublica("/auth/callback")).toBe(true);
  });

  it("no confunde un prefijo con el inicio de otra ruta", () => {
    expect(esRutaPublica("/loginx")).toBe(false);
    expect(esRutaPublica("/")).toBe(false);
    expect(esRutaPublica("/proyectos/nuevo")).toBe(false);
  });
});
