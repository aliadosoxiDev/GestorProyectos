import { describe, expect, it } from "vitest";
import { minimoPalabras, palabrasBusqueda, textoPlano } from "./palabras-busqueda";

describe("palabrasBusqueda", () => {
  it("quita tildes, plurales, palabras vacías y cifras cortas", () => {
    expect(palabrasBusqueda("Simulador de las 20 aulas para Apía y los portátiles")).toEqual(["simulador", "aula", "apia", "portatil"]);
  });

  it("deja enteras las cifras con separadores", () => {
    expect(palabrasBusqueda("$340.626.752")).toEqual(["340.626.752"]);
  });

  it("queda vacía si no hay nada que buscar por palabras", () => {
    expect(palabrasBusqueda("0% de")).toEqual([]);
  });
});

it("textoPlano conserva las posiciones", () => {
  expect(textoPlano("Año en APÍA")).toBe("ano en apia");
});

it("pide más de la mitad de las palabras", () => {
  expect([1, 2, 3, 4, 6].map(minimoPalabras)).toEqual([1, 2, 2, 3, 4]);
});
