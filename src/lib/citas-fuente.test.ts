import { describe, expect, it } from "vitest";
import { borrarCitas, CITA, escribirCita, partesDeCita } from "./citas-fuente";

const citas = (texto: string) => texto.match(CITA) ?? [];

describe("citas de fuente", () => {
  it("reconoce las citas simples y las que llevan página, tabla o varias fuentes", () => {
    const escritas = ["[1]", "[1, 2]", "[1, p. 74]", "[1, p. 74, Tabla 71]", "[1, pp. 14, 88-89]", "[1, p. 83, Tabla 80; 10; 12]", "[1, 2, pág. 3]", "[3, Tabla 5]"];
    for (const c of escritas) expect(citas(`Son 29 sedes ${c}.`)).toEqual([c]);
  });

  it("no toma por cita otros corchetes", () => {
    for (const c of ["[2025]", "[10 de agosto]", "[12, Risaralda]", "[CDP.pdf, p. 3]", "[1, 250]"]) expect(citas(`Dato ${c}.`)).toEqual([]);
  });

  it("separa cada fuente de su lugar y no confunde una página con una fuente", () => {
    expect(partesDeCita("[1, pp. 14, 88-89]")).toEqual([{ fuente: 1, lugar: "pp. 14, 88-89" }]);
    expect(partesDeCita("[1, p. 83, Tabla 80; 10; 12]")).toEqual([
      { fuente: 1, lugar: "p. 83, Tabla 80" },
      { fuente: 10, lugar: null },
      { fuente: 12, lugar: null },
    ]);
    expect(partesDeCita("[2, 4][5]").map((p) => p.fuente)).toEqual([2, 4, 5]);
  });

  it("vuelve a escribir la cita con las mismas fuentes y lugares", () => {
    expect(escribirCita(partesDeCita("[1, p. 83; 2]"))).toBe("[1, p. 83][2]");
    for (const c of ["[1]", "[1, 2]", "[1, p. 74, Tabla 71]", "[1, p. 83, Tabla 80][10, 12]"]) expect(escribirCita(partesDeCita(c))).toBe(c);
  });

  it("borra las citas con su espacio", () => {
    expect(borrarCitas("En 29 sedes [1, p. 74, Tabla 71], con internet [1, pp. 14, 88-89; 2].")).toBe("En 29 sedes, con internet.");
  });
});
