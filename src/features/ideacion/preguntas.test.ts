import { describe, expect, it } from "vitest";
import { HUGO_DECIDE, normalizarPreguntas, resolverRespuestas, textoDecisiones } from "./preguntas";

const pregunta = (opciones: string[], texto = "¿Qué problema atiende el proyecto?") => ({ pregunta: texto, porQue: "Hay dos lecturas.", opciones });

describe("normalizarPreguntas", () => {
  it("asigna ids y descarta las preguntas sin dos opciones distintas", () => {
    const salida = normalizarPreguntas([
      pregunta(["La deserción escolar", "Las sedes dañadas por el sismo"]),
      pregunta(["Solo una", " Solo una "], "¿Repetida?"),
      pregunta(["Sí", "No", "Tal vez", "Depende", "Otra más"], "¿Muchas opciones?"),
    ]);
    expect(salida).toHaveLength(2);
    expect(salida[0]).toMatchObject({ id: "p1", opciones: [{ id: "a" }, { id: "b" }] });
    expect(salida[1].id).toBe("p2");
    expect(salida[1].opciones.map((o) => o.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("no pasa de tres preguntas", () => {
    expect(normalizarPreguntas(Array.from({ length: 5 }, () => pregunta(["A", "B"])))).toHaveLength(3);
  });
});

describe("resolverRespuestas", () => {
  const preguntas = normalizarPreguntas([pregunta(["La deserción escolar", "Las sedes dañadas"]), pregunta(["Ordinaria", "Reconstrucción"], "¿Modalidad?")]);

  it("resuelve la opción, prefiere el texto libre y deja a Hugo lo no respondido", () => {
    expect(
      resolverRespuestas(preguntas, [{ preguntaId: "p1", opcionId: "b", otra: "  Ambas, pero la deserción primero " }]),
    ).toEqual([
      { pregunta: "¿Qué problema atiende el proyecto?", respuesta: "Ambas, pero la deserción primero" },
      { pregunta: "¿Modalidad?", respuesta: HUGO_DECIDE },
    ]);
    expect(resolverRespuestas(preguntas, [{ preguntaId: "p2", opcionId: "a", otra: null }])[1].respuesta).toBe("Ordinaria");
  });

  it("ignora una opción que no existe", () => {
    expect(resolverRespuestas(preguntas, [{ preguntaId: "p1", opcionId: "z", otra: "" }])[0].respuesta).toBe(HUGO_DECIDE);
  });
});

describe("textoDecisiones", () => {
  it("queda vacío sin respuestas", () => {
    expect(textoDecisiones([])).toBe("");
  });
});

describe("normalizarPreguntas con la salida desordenada de un modelo", () => {
  it("quita letras y comodines de las opciones y pasa el contexto de la pregunta al porqué", () => {
    const [p] = normalizarPreguntas([
      {
        pregunta:
          "¿Qué intervención debe atacar la deserción? La necesidad es estructural y la norma prohíbe el gasto de funcionamiento. Por favor elija una opción:",
        porQue: "Debe ser obra o dotación.",
        opciones: [
          "Opción A: Infraestructura educativa",
          "b) Conectividad y equipos TIC",
          "Opción C: otra combinación o enfoque diferente que el equipo considere pertinente.",
          "Ninguna de las anteriores",
        ],
      },
    ]);
    expect(p.pregunta).toBe("¿Qué intervención debe atacar la deserción?");
    expect(p.porQue).toBe("La necesidad es estructural y la norma prohíbe el gasto de funcionamiento. Debe ser obra o dotación.");
    expect(p.opciones.map((o) => o.texto)).toEqual(["Infraestructura educativa", "Conectividad y equipos TIC"]);
  });

  it("no confunde una opción que empieza por una palabra con una letra", () => {
    const [p] = normalizarPreguntas([pregunta(["Dotación de equipos", "Adecuación de aulas"])]);
    expect(p.opciones.map((o) => o.texto)).toEqual(["Dotación de equipos", "Adecuación de aulas"]);
  });
});
