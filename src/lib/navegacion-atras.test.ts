import { describe, expect, it } from "vitest";
import {
  actualizarRastro,
  leerRastro,
  mostrarVolver,
  olvidarRuta,
  rutaAnterior,
} from "./navegacion-atras";

describe("navegación atrás", () => {
  it("no muestra el botón en el tablero", () => {
    expect(mostrarVolver("/")).toBe(false);
    expect(mostrarVolver("/proyectos/nuevo")).toBe(true);
    expect(mostrarVolver("/proyectos/abc")).toBe(true);
  });

  it("agrega rutas nuevas y recorta al volver a una ya visitada", () => {
    expect(actualizarRastro(["/"], "/proyectos/a")).toEqual(["/", "/proyectos/a"]);
    expect(actualizarRastro(["/", "/proyectos/a"], "/proyectos/a")).toEqual(["/", "/proyectos/a"]);
    expect(actualizarRastro(["/", "/proyectos/a", "/proyectos/b"], "/")).toEqual(["/"]);
  });

  it("limita el tamaño del rastro y descarta rutas externas", () => {
    const largo = Array.from({ length: 30 }, (_, i) => `/proyectos/${i}`);
    expect(actualizarRastro(largo, "/")).toHaveLength(20);
    expect(actualizarRastro(["//otro.sitio", "/"], "/proyectos/a")).toEqual(["/", "/proyectos/a"]);
  });

  it("usa la ruta anterior del rastro", () => {
    expect(rutaAnterior(["/", "/proyectos/a"], "/proyectos/a")).toBe("/");
    expect(rutaAnterior(["/proyectos/a", "/proyectos/b"], "/proyectos/b")).toBe("/proyectos/a");
  });

  it("no retrocede si el rastro no termina en la ruta actual o no hay anterior", () => {
    expect(rutaAnterior(["/proyectos/a"], "/proyectos/a")).toBeNull();
    expect(rutaAnterior(["/", "/proyectos/a"], "/proyectos/b")).toBeNull();
    expect(rutaAnterior([], "/proyectos/a")).toBeNull();
  });

  it("olvida el formulario reemplazado al crear un proyecto", () => {
    const rastro = ["/", "/proyectos/nuevo"];
    const siguiente = actualizarRastro(olvidarRuta(rastro, "/proyectos/nuevo"), "/proyectos/a");
    expect(rutaAnterior(siguiente, "/proyectos/a")).toBe("/");
    expect(olvidarRuta(rastro, "/proyectos/x")).toBe(rastro);
  });

  it("lee el rastro guardado de forma defensiva", () => {
    expect(leerRastro(null)).toEqual([]);
    expect(leerRastro("{roto")).toEqual([]);
    expect(leerRastro('{"a":1}')).toEqual([]);
    expect(leerRastro('["/", 3]')).toEqual([]);
    expect(leerRastro('["/", "/proyectos/a"]')).toEqual(["/", "/proyectos/a"]);
  });
});
