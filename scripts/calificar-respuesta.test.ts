import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calificar, casosChat, contieneTermino } from "./calificar-respuesta";

describe("contieneTermino", () => {
  it("compara sin tildes ni mayúsculas", () => {
    expect(contieneTermino("Sedes de APIA: 14", "Apía")).toBe(true);
    expect(contieneTermino("la sede La Virginia", "LA VIRGINIA")).toBe(true);
  });

  it("exige la cifra completa", () => {
    expect(contieneTermino("Quinchía tiene 23 sedes.", "23")).toBe(true);
    expect(contieneTermino("Quinchía tiene 123 sedes", "23")).toBe(false);
    expect(contieneTermino("en 2.023 estudiantes", "2")).toBe(false);
    expect(contieneTermino("(23)", "23")).toBe(true);
  });
});

describe("calificar", () => {
  const pregunta = { debeIncluir: ["23", ["Guática", "Guatica"]], noDebeIncluir: ["en blanco"] };

  it("es correcta con todos los esperados y ningún prohibido", () => {
    expect(calificar("Son 23 sedes. Guatica tiene datos.", pregunta)).toEqual({ correcta: true, faltantes: [], sobrantes: [] });
  });

  it("exige al inicio lo que no puede quedar en el detalle", () => {
    const caso = { debeIncluir: [], noDebeIncluir: [], alInicio: ["388"] };
    expect(calificar("Son 388 millones.", caso).correcta).toBe(true);
    expect(calificar(`${"a ".repeat(300)}388`, caso).faltantes).toEqual(["al inicio: 388"]);
  });

  it("exige lo que Hugo debía hacer", () => {
    const caso = { debeIncluir: [], noDebeIncluir: [], debeHacer: "edicion" as const };
    expect(calificar("Listo.", caso, "edicion").correcta).toBe(true);
    expect(calificar("Listo.", caso, "ajuste").faltantes).toEqual(["hacer edicion (hizo ajuste)"]);
  });

  it("califica las herramientas que usó", () => {
    const caso = { debeIncluir: [], noDebeIncluir: [], debeUsar: [["queFalta", "leerRequisitos"]], noDebeUsar: ["editarCapitulo"] };
    expect(calificar("Listo.", caso, undefined, ["leerRequisitos"]).correcta).toBe(true);
    expect(calificar("Listo.", caso, undefined, ["editarCapitulo"])).toEqual({
      correcta: false,
      faltantes: ["usar queFalta o leerRequisitos"],
      sobrantes: ["usar editarCapitulo"],
    });
  });

  it("nombra lo que falta y lo que sobra", () => {
    expect(calificar("Son 22 sedes y las tablas están en blanco.", pregunta)).toEqual({
      correcta: false,
      faltantes: ["23", "Guática o Guatica"],
      sobrantes: ["en blanco"],
    });
  });
});

describe("casosChat", () => {
  it("completa las listas que faltan", () => {
    const casos = casosChat.parse({
      proyectoId: "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f",
      preguntas: [{ id: "a", pregunta: "¿Cuántas sedes?" }],
    });
    expect(casos.preguntas[0]).toMatchObject({ debeIncluir: [], noDebeIncluir: [] });
  });

  it.each(["chat-expediente-risaralda.json", "ideacion-risaralda.json", "herramientas-estructuracion-risaralda.json", "chat-memoria-risaralda.json", "herramientas-formulacion-risaralda.json", "herramientas-formulacion-sin-documento-risaralda.json"])("acepta los casos guardados de %s, con ids únicos", (nombre) => {
    const archivo = path.resolve(import.meta.dirname, "../test/fixtures", nombre);
    const { preguntas } = casosChat.parse(JSON.parse(readFileSync(archivo, "utf8")));
    expect(new Set(preguntas.map((p) => p.id)).size).toBe(preguntas.length);
  });
});
