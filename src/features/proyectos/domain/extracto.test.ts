import { describe, expect, it } from "vitest";
import { extracto } from "./extracto";

/** El extracto como texto, con las coincidencias entre corchetes. */
const marcado = (texto: string, terminos: string[]) =>
  extracto(texto, terminos).map((t) => (t.coincide ? `[${t.texto}]` : t.texto)).join("");

const relleno = "palabras de relleno ".repeat(30);

describe("extracto", () => {
  it("deja a la vista la coincidencia, sin tildes ni mayúsculas, y no corta palabras", () => {
    const r = marcado(`${relleno}El Acueducto Veredal de Apía ${relleno}`, ["acueducto", "apia"]);
    expect(r).toContain("El [Acueducto] Veredal de [Apía]");
    expect(r).toMatch(/^…(palabras|de|relleno) .* (palabras|de|relleno)…$/);
  });

  it("prefiere el lugar donde los términos aparecen juntos", () => {
    expect(marcado(`Agua. ${relleno} agua para la vereda`, ["agua", "vereda"])).toContain("[agua] para la [vereda]");
  });

  it("une las líneas y quita la marca de página", () => {
    expect(marcado("[Página 2]\nSedes\n\neducativas", ["sede"])).toBe("[Sedes] educativas");
  });

  it("encuentra una frase que empieza dentro de una palabra", () => {
    expect(marcado(`${relleno}El Acueducto ${relleno}`, ["ueducto"])).toContain("Ac[ueducto]");
  });

  it("quita las celdas vacías de las tablas", () => {
    expect(marcado("Sede | Alta | | | | Baja", ["sede"])).toBe("[Sede] | Alta | Baja");
  });

  it("sin coincidencias muestra el comienzo", () => {
    expect(marcado("Objeto del contrato", ["puente"])).toBe("Objeto del contrato");
  });
});
