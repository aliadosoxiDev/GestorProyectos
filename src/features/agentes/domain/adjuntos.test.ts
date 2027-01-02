import { describe, expect, it } from "vitest";
import { conNombreUnico, documentosSenalados, notaSenalados } from "./adjuntos";

describe("conNombreUnico", () => {
  it("distingue el archivo del chat del que se llama igual en el expediente y de otro del chat", () => {
    const nombres = conNombreUnico([{ nombre: "Acta.pdf" }, { nombre: "acta.pdf" }, { nombre: "foto" }, { nombre: "foto" }], ["ACTA.pdf"]).map((a) => a.nombre);
    expect(nombres).toEqual(["Acta (del chat).pdf", "acta (del chat 2).pdf", "foto", "foto (del chat)"]);
  });
});

describe("documentosSenalados", () => {
  const documentos = ["Acta 1.pdf", "Acta 1.pdf firmada.pdf", "Presupuesto año 2026.xlsx"];

  it("encuentra nombres con espacios y tildes, en el orden del mensaje", () => {
    expect(documentosSenalados("Compara @Presupuesto año 2026.xlsx con @Acta 1.pdf, por favor", documentos)).toEqual(["Presupuesto año 2026.xlsx", "Acta 1.pdf"]);
  });

  it("no toma un nombre corto que es parte de uno largo, ni uno escrito sin @", () => {
    expect(documentosSenalados("Lee @Acta 1.pdf firmada.pdf y no Presupuesto año 2026.xlsx", documentos)).toEqual(["Acta 1.pdf firmada.pdf"]);
  });

  it("sin documentos señalados no le dice nada a Hugo", () => {
    expect(notaSenalados(documentosSenalados("correo a paula@ejemplo.com", documentos))).toBe("");
  });
});
