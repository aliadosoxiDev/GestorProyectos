import { describe, expect, it } from "vitest";
import { destinoSubidaSchema, filtroBibliotecaSchema, hrefBiblioteca, hrefDocumentoBiblioteca } from "./schemas";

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

describe("destinoSubidaSchema", () => {
  it("acepta cualquier carpeta de categoría y la subcarpeta solo en las de proyectos", () => {
    expect(destinoSubidaSchema.parse({ categoria: "precios" })).toEqual({ categoria: "precios" });
    expect(destinoSubidaSchema.parse({ categoria: "propios", nombre: "  Colegio  Apía " })).toEqual({ categoria: "propios", nombre: "Colegio Apía" });
    expect(destinoSubidaSchema.safeParse({ categoria: "precios", nombre: "Colegio Apía" }).success).toBe(false);
  });
});
