import { describe, expect, it } from "vitest";
import { archivoBibliotecaSchema, destinoSubidaSchema, filtroBibliotecaSchema, hrefBiblioteca, hrefDocumentoBiblioteca, paginaDocumentoSchema, tipoBiblioteca, usosSchema } from "./schemas";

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

  it("lleva la pestaña, la consulta abierta y la lista completa en la URL", () => {
    expect(hrefBiblioteca({ seccion: "consultas", consulta: "apu" })).toBe("/biblioteca?seccion=consultas&consulta=apu");
    expect(filtroBibliotecaSchema.parse({ seccion: "otra", ver: "todos", origen: "externa" })).toEqual({ ver: "todos" });
  });

  it("construye enlaces conservando carpeta y vista", () => {
    expect(hrefBiblioteca()).toBe("/biblioteca");
    expect(hrefBiblioteca({ categoria: "listas", vista: "lista" })).toBe("/biblioteca?categoria=listas&vista=lista");
    expect(hrefDocumentoBiblioteca("anexo-1", { categoria: "normativa", orden: "desc" })).toBe(
      "/biblioteca/anexo-1?categoria=normativa&orden=desc",
    );
    expect(hrefDocumentoBiblioteca("anexo-1", { q: "agua" }, 12)).toBe("/biblioteca/anexo-1?q=agua&pagina=12");
    expect(paginaDocumentoSchema.parse("12")).toBe(12);
    expect(paginaDocumentoSchema.parse("x")).toBeUndefined();
  });
});

describe("destinoSubidaSchema", () => {
  it("acepta cualquier carpeta de categoría y la subcarpeta solo en las de proyectos", () => {
    expect(destinoSubidaSchema.parse({ categoria: "precios" })).toEqual({ categoria: "precios" });
    expect(destinoSubidaSchema.parse({ categoria: "propios", nombre: "  Colegio  Apía " })).toEqual({ categoria: "propios", nombre: "Colegio Apía" });
    expect(destinoSubidaSchema.safeParse({ categoria: "precios", nombre: "Colegio Apía" }).success).toBe(false);
  });
});

describe("quién lee un documento", () => {
  it("Hugo lo lee siempre y los agentes se guardan en orden fijo y sin repetir", () => {
    expect(usosSchema.parse(undefined)).toEqual(["chat"]);
    expect(usosSchema.parse(["formulador", "evaluador", "formulador"])).toEqual(["evaluador", "formulador", "chat"]);
    expect(usosSchema.safeParse(["chat"]).success).toBe(false);
  });
});

it("admite el simulador .xlsm aunque el navegador no reconozca su tipo", () => {
  for (const tipo of ["", "application/vnd.ms-excel.sheet.macroenabled.12"]) {
    const mimeType = tipoBiblioteca("simulador.XLSM", tipo);
    expect(archivoBibliotecaSchema.safeParse({ nombre: "simulador.XLSM", mimeType, tamanoBytes: 1 }).success).toBe(true);
  }
  expect(tipoBiblioteca("nota.md", "")).toBe("text/markdown");
  expect(tipoBiblioteca("acta.pdf", "application/pdf")).toBe("application/pdf");
});
