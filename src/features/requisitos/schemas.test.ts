import { describe, expect, it } from "vitest";
import { requisitoSchema } from "./schemas";

const base = { codigo: "oxir-14", nombre: "Sectoriales", descripcion: "Anexo 1", categoria: "Sectoriales", documento: "sectoriales", obligatorio: true,
  exigibleDesde: "estructuracion", verificaCon: "expediente", exceptuable: false };

describe("requisitoSchema", () => {
  it("numera las comprobaciones con el código y su posición", () => {
    const r = requisitoSchema.parse({
      ...base,
      comprobaciones: [
        { pregunta: "¿Hay certificado de la secretaría?", fuente: "Anexo 1, pág. 65", condicion: "  ", tipologias: [] },
        { pregunta: "¿Trae fichas técnicas?", fuente: "Anexo 1, pág. 66", condicion: "Solo si hay equipos.", tipologias: ["educacion_computo_tic"] },
      ],
    });
    expect(r.comprobaciones).toEqual([
      { id: "OXIR-14.1", pregunta: "¿Hay certificado de la secretaría?", fuente: "Anexo 1, pág. 65", condicion: null, tipologias: [] },
      { id: "OXIR-14.2", pregunta: "¿Trae fichas técnicas?", fuente: "Anexo 1, pág. 66", condicion: "Solo si hay equipos.", tipologias: ["educacion_computo_tic"] },
    ]);
  });

  it("exige la etapa y la forma de verificarlo del catálogo", () => {
    expect(requisitoSchema.safeParse({ ...base, exigibleDesde: "piloto" }).success).toBe(false);
    expect(requisitoSchema.safeParse({ ...base, verificaCon: undefined }).success).toBe(false);
  });

  it("sin comprobaciones queda una lista vacía", () => {
    expect(requisitoSchema.parse(base).comprobaciones).toEqual([]);
  });

  it("exige pregunta y fuente, y tipologías del catálogo", () => {
    const con = (c: object) => requisitoSchema.safeParse({ ...base, comprobaciones: [{ pregunta: "¿Hay certificado?", fuente: "Anexo 1", ...c }] }).success;
    expect(con({})).toBe(true);
    expect(con({ pregunta: "" })).toBe(false);
    expect(con({ fuente: "" })).toBe(false);
    expect(con({ tipologias: ["no_existe"] })).toBe(false);
  });
});
