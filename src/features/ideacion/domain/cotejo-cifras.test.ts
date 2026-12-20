import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema";
import { perfilBase } from "../../../../test/fixtures/perfil-idea";
import { cifrasCitadas, cotejarCifras, textoCotejo } from "./cotejo-cifras";

const perfil: PerfilIdea = {
  ...perfilBase,
  nombre: "Dotación de 306 sedes [2]",
  problema: "Baja conectividad en 306 sedes rurales [2]. La matrícula es de 58.000 estudiantes [1, 2].",
  causas: ["Solo 12 sedes tienen fibra [3]", "Velocidad de 5 Mbps [2]"],
  poblacion: { descripcion: "Estudiantes rurales [2]", cantidad: 58000, fuente: "Matriz" },
  fuentes: [
    { titulo: "UNGRD", url: "https://ungrd.gov.co", documento: null, aporta: "Afectación" },
    { titulo: "Matriz", url: null, documento: "Matriz 4 perfiles.xlsx", aporta: "Sedes y matrícula" },
    { titulo: "Encuesta", url: null, documento: "Encuesta Quinchía.docx", aporta: "Fibra" },
  ],
};

describe("cifrasCitadas", () => {
  it("toma las cifras de la cláusula de cada cita a un documento, sin el nombre ni las fuentes web", () => {
    // Las cifras largas primero.
    expect(cifrasCitadas(perfil)).toEqual([
      { campo: "problema", cifra: "58.000", fuente: 2, documento: "Matriz 4 perfiles.xlsx", frase: "La matrícula es de 58.000 estudiantes" },
      { campo: "problema", cifra: "306", fuente: 2, documento: "Matriz 4 perfiles.xlsx", frase: "Baja conectividad en 306 sedes rurales" },
      { campo: "causas.0", cifra: "12", fuente: 3, documento: "Encuesta Quinchía.docx", frase: "Solo 12 sedes tienen fibra" },
    ]);
  });
});

describe("cotejarCifras", () => {
  const textos: Record<string, string> = {
    "Matriz 4 perfiles.xlsx": "Sede | Matrícula\nTotal sedes | 306\nTotal | 58 000",
  };
  const cotejo = cotejarCifras(cifrasCitadas(perfil), (d) => textos[d] ?? null);

  it("encuentra la cifra con otros separadores y dice cuándo no hay texto para cotejar", () => {
    expect(cotejo.map((c) => [c.cifra, c.encontrada])).toEqual([["58.000", true], ["306", true], ["12", null]]);
    expect(cotejo[0].contexto).toContain("Total | 58 000");
  });

  it("marca la cifra que el documento no tiene", () => {
    const [c] = cotejarCifras([{ campo: "problema", cifra: "310", fuente: 2, documento: "Matriz 4 perfiles.xlsx", frase: "310 sedes" }], (d) => textos[d] ?? null);
    expect(c.encontrada).toBe(false);
    expect(textoCotejo([c])).toContain('"310" en problema, citada a [2] Matriz 4 perfiles.xlsx: NO aparece');
  });

  it("elige la aparición cuyo contexto se parece a la frase citada", () => {
    const relleno = " fila".repeat(80);
    const texto = `Grado | 39 | 41${relleno}\nDesertores en secundaria: 39 estudiantes${relleno}`;
    const [c] = cotejarCifras([{ campo: "problema", cifra: "39", fuente: 2, documento: "d", frase: "39 desertores en secundaria" }], () => texto);
    expect(c.contexto).toContain("Desertores en secundaria: 39");
  });

  it("no arma texto sin cifras citadas a documentos", () => {
    expect(textoCotejo([])).toBeNull();
  });
});
