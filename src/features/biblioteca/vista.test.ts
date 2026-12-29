import { describe, expect, it } from "vitest";
import { hrefBiblioteca } from "./schemas";
import { filtroDeVista, leerVista } from "./vista";

const urlDe = (consulta: string) => hrefBiblioteca(filtroDeVista(leerVista(new URLSearchParams(consulta))));

describe("vista de la biblioteca en la URL", () => {
  it("abre en lista y no lo escribe en la URL", () => {
    expect(leerVista(new URLSearchParams("categoria=listas")).vista).toBe("lista");
    expect(urlDe("categoria=listas")).toBe("/biblioteca?categoria=listas");
    expect(urlDe("categoria=listas&vista=lista")).toBe("/biblioteca?categoria=listas");
  });

  it("conserva la cuadrícula elegida al recargar o volver", () => {
    expect(leerVista(new URLSearchParams("categoria=listas&vista=cuadricula")).vista).toBe("cuadricula");
    expect(urlDe("categoria=listas&vista=cuadricula")).toBe("/biblioteca?categoria=listas&vista=cuadricula");
  });
});
