import { describe, expect, it } from "vitest";
import { BORRADOR_VACIO, caracteresBorrador, leerBorrador, recortarBorrador } from "./borrador";

describe("leerBorrador", () => {
  it("separa la cabecera y deja solo los campos con texto, en el orden de la ficha", () => {
    expect(
      leerBorrador({
        causas: ["Sin fibra", "", "Equipos viejos"],
        problema: "Sedes sin conectividad",
        nombre: "Conectividad escolar",
        poblacion: { descripcion: "Estudiantes rurales" },
        alternativa: { productos: ["Sedes conectadas"] },
        resumen: "   ",
      }),
    ).toEqual({
      nombre: "Conectividad escolar",
      resumen: null,
      preguntas: [],
      campos: [
        { clave: "problema", titulo: "Problema central", lista: false, textos: ["Sedes sin conectividad"] },
        { clave: "causas", titulo: "Causas", lista: true, textos: ["Sin fibra", "Equipos viejos"] },
        { clave: "poblacion", titulo: "Población beneficiaria", lista: false, textos: ["Estudiantes rurales"] },
        { clave: "productos", titulo: "Productos y entregables", lista: true, textos: ["Sedes conectadas"] },
      ],
    });
  });

  it("en el planteamiento lee las preguntas y el perfil anidado", () => {
    expect(
      leerBorrador({ preguntas: [{ pregunta: "¿Brecha o sismo?" }, { porQue: "sin pregunta aún" }], perfil: { nombre: "Idea" } }),
    ).toEqual({ nombre: "Idea", resumen: null, preguntas: ["¿Brecha o sismo?"], campos: [] });
  });

  it("tolera lo que no tiene forma de perfil", () => {
    expect(leerBorrador(null)).toEqual(BORRADOR_VACIO);
    expect(leerBorrador("texto")).toEqual(BORRADOR_VACIO);
    expect(leerBorrador({ causas: "no es lista", preguntas: [], perfil: null })).toEqual(BORRADOR_VACIO);
  });
});

describe("recortarBorrador", () => {
  const borrador = leerBorrador({ nombre: "Nombre", resumen: "Resumen", causas: ["Uno", "Dos"] });

  it("cuenta todos los caracteres visibles", () => {
    expect(caracteresBorrador(borrador)).toBe(6 + 7 + 3 + 3);
  });

  it("deja ver solo hasta donde va la escritura, en orden", () => {
    expect(recortarBorrador(borrador, 9)).toEqual({ nombre: "Nombre", resumen: "Res", preguntas: [], campos: [] });
    expect(recortarBorrador(borrador, 16)).toMatchObject({ campos: [{ clave: "causas", textos: ["Uno"] }] });
    expect(recortarBorrador(borrador, 0)).toEqual(BORRADOR_VACIO);
    expect(recortarBorrador(borrador, 1000)).toEqual(borrador);
  });
});
