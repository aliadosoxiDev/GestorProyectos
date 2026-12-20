import { describe, expect, it } from "vitest";
import { seccionesBorrador } from "./borrador";

describe("seccionesBorrador", () => {
  it("muestra solo los campos con texto, en el orden de la ficha", () => {
    const secciones = seccionesBorrador({
      problema: "Sedes sin conectividad",
      nombre: "Conectividad escolar",
      causas: ["Sin fibra", "", "Equipos viejos"],
      poblacion: { descripcion: "Estudiantes rurales" },
      alternativa: { productos: ["Sedes conectadas"] },
      resumen: "   ",
    });
    expect(secciones).toEqual([
      { titulo: "Nombre", textos: ["Conectividad escolar"] },
      { titulo: "Problema central", textos: ["Sedes sin conectividad"] },
      { titulo: "Causas", textos: ["Sin fibra", "Equipos viejos"] },
      { titulo: "Población beneficiaria", textos: ["Estudiantes rurales"] },
      { titulo: "Productos", textos: ["Sedes conectadas"] },
    ]);
  });

  it("en el planteamiento pone primero las preguntas y lee el perfil anidado", () => {
    expect(
      seccionesBorrador({ preguntas: [{ pregunta: "¿Brecha o sismo?" }, { porQue: "sin pregunta aún" }], perfil: { nombre: "Idea" } }),
    ).toEqual([
      { titulo: "Preguntas para el equipo", textos: ["¿Brecha o sismo?"] },
      { titulo: "Nombre", textos: ["Idea"] },
    ]);
  });

  it("tolera lo que no tiene forma de perfil", () => {
    expect(seccionesBorrador(null)).toEqual([]);
    expect(seccionesBorrador("texto")).toEqual([]);
    expect(seccionesBorrador({ causas: "no es lista", preguntas: [], perfil: null })).toEqual([]);
  });
});
