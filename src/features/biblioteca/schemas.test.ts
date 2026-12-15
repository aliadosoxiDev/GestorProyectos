import { describe, expect, it } from "vitest";
import { filtroBibliotecaSchema, hrefBiblioteca, hrefDocumentoBiblioteca } from "./schemas";

describe("filtros y rutas de la biblioteca", () => {
  it("acepta carpeta, vista y orden válidos e ignora valores desconocidos", () => {
    expect(
      filtroBibliotecaSchema.parse({
        categoria: "normativa",
        vista: "lista",
        orden: "desc",
        q: "  anexo 1  ",
      }),
    ).toEqual({
      categoria: "normativa",
      vista: "lista",
      orden: "desc",
      q: "anexo 1",
    });

    expect(
      filtroBibliotecaSchema.parse({
        categoria: "inexistente",
        vista: "mosaico",
        orden: "aleatorio",
      }),
    ).toEqual({});
  });

  it("construye enlaces conservando carpeta y vista", () => {
    expect(hrefBiblioteca()).toBe("/biblioteca");
    expect(hrefBiblioteca({ categoria: "listas", vista: "lista" })).toBe("/biblioteca?categoria=listas&vista=lista");
    expect(hrefDocumentoBiblioteca("anexo-1", { categoria: "normativa", orden: "desc" })).toBe(
      "/biblioteca/anexo-1?categoria=normativa&orden=desc",
    );
  });
});
