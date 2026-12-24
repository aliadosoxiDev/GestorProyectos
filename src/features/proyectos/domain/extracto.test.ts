import { describe, expect, it } from "vitest";
import { extracto } from "./extracto";

const relleno = "palabras de relleno ".repeat(30);

describe("extracto", () => {
  it("deja a la vista la coincidencia, sin tildes ni mayúsculas, y no corta palabras", () => {
    const r = extracto(`${relleno}El Acueducto Veredal de Apía ${relleno}`, ["acueducto", "apia"]);
    expect(r).toContain("El Acueducto Veredal de Apía");
    expect(r).toMatch(/^…(palabras|de|relleno) .* (palabras|de|relleno)…$/);
  });

  it("prefiere el lugar donde los términos aparecen juntos", () => {
    expect(extracto(`Agua. ${relleno} agua para la vereda`, ["agua", "vereda"])).toContain("agua para la vereda");
  });

  it("une las líneas y quita la marca de página", () => {
    expect(extracto("[Página 2]\nSedes\n\neducativas", ["sede"])).toBe("Sedes educativas");
  });

  it("encuentra una frase que empieza dentro de una palabra", () => {
    expect(extracto(`${relleno}El Acueducto ${relleno}`, ["ueducto"])).toContain("Acueducto");
  });

  it("quita las celdas vacías de las tablas", () => {
    expect(extracto("Sede | Alta | | | | Baja", ["sede"])).toBe("Sede | Alta | Baja");
  });

  it("sin coincidencias muestra el comienzo", () => {
    expect(extracto("Objeto del contrato", ["puente"])).toBe("Objeto del contrato");
  });
});
