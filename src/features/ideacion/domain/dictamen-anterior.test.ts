import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { cambiosEntre, observacionesQueSiguen, textoDictamenAnterior } from "./dictamen-anterior";

const validacion = {
  pasa: true,
  resumen: "Lista.",
  observaciones: [{ aspecto: "evidencia", severidad: "media" as const, detalle: "Falta la fuente.", sugerencia: "Cítala." }],
};

describe("cambiosEntre", () => {
  it("no ve cambios si solo cambió el orden de las claves, como al leer un jsonb", () => {
    const { alternativa } = perfilBase;
    expect(cambiosEntre(perfilBase, { ...perfilBase, alternativa: { productos: alternativa.productos, descripcion: alternativa.descripcion } })).toEqual([]);
  });

  it("dice qué texto cambió y qué se agregó o se quitó de una lista", () => {
    const [primero, ...resto] = perfilBase.efectos;
    const cambios = cambiosEntre(perfilBase, { ...perfilBase, resumen: "Otro resumen", efectos: [...resto, "Menor permanencia"] });
    expect(cambios).toEqual([
      expect.stringContaining("- resumen: antes decía"),
      `- efectos: se quitó "${primero}"`,
      '- efectos: se agregó "Menor permanencia"',
    ]);
  });
});

describe("textoDictamenAnterior", () => {
  it("lleva las observaciones y dice si la ficha no cambió o si no hay registro", () => {
    const texto = textoDictamenAnterior({ validacion, perfil: perfilBase }, perfilBase);
    expect(texto).toContain("A1. [media] evidencia: Falta la fuente.");
    expect(texto).toContain("La ficha no cambió.");
    expect(textoDictamenAnterior({ validacion, perfil: null }, perfilBase)).toContain("No quedó registro");
    expect(textoDictamenAnterior(null, perfilBase)).toBe("");
  });
});

describe("observacionesQueSiguen", () => {
  const [una] = validacion.observaciones;
  const anterior = { validacion: { ...validacion, observaciones: [{ ...una, detalle: "Del código", origen: "codigo" as const }, una, { ...una, detalle: "Otra" }] }, perfil: null };

  it("conserva intactas las que el validador no cierra, también si las olvida, y no arrastra las del código", () => {
    expect(observacionesQueSiguen(anterior, [])).toEqual([una, { ...una, detalle: "Otra" }]);
    expect(observacionesQueSiguen(anterior, [{ etiqueta: "A1", estado: "resuelta", motivo: "Ya cita la fuente." }])).toEqual([{ ...una, detalle: "Otra" }]);
  });

  it("no cierra una observación sin motivo", () => {
    expect(observacionesQueSiguen(anterior, [{ etiqueta: "A1", estado: "equivocada", motivo: " " }])).toHaveLength(2);
    expect(observacionesQueSiguen(null, [])).toEqual([]);
  });
});
