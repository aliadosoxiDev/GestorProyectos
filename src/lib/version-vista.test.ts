import { describe, expect, it } from "vitest";
import { conVersionVista, VERSION_VISTA_DOCUMENTOS } from "./version-vista";

describe("conVersionVista", () => {
  it("usa `?` o `&` según la URL ya traiga parámetros", () => {
    expect(conVersionVista("/api/x/vista")).toBe(`/api/x/vista?v=${VERSION_VISTA_DOCUMENTOS}`);
    expect(conVersionVista("/api/x.docx?vista=1")).toBe(`/api/x.docx?vista=1&v=${VERSION_VISTA_DOCUMENTOS}`);
  });

  it("antepone la clave del documento a la versión del dibujo", () => {
    expect(conVersionVista("/api/x/vista?version=abc", 3)).toBe(`/api/x/vista?version=abc&v=3-${VERSION_VISTA_DOCUMENTOS}`);
  });
});
