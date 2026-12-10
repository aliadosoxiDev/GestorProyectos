import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fuentesSchema, partirPorLineasDeInversion, slug } from "./referencia";

/** Forma del Anexo 1 tal como sale de `leerPdf`: tabla de contenido y títulos que ocupan dos líneas. */
const ANEXO = `[Página 1]
ANEXO 1
Requisitos generales y específicos

[Página 2]
TABLA DE CONTENIDO
1. LÍNEA DE INVERSIÓN EN AGUA POTABLE Y SANEAMIENTO ______ 3
2. LÍNEA DE INVERSIÓN DE ENERGÍA, Y PAGO
POR SERVICIOS AMBIENTALES ______ 4
3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES __ 5

[Página 3]
1. LÍNEA DE INVERSIÓN EN AGUA POTABLE Y
SANEAMIENTO
Entidad nacional competente: Ministerio de Vivienda
REQUISITOS GENERALES:
Concepto técnico.

[Página 4]
Sigue agua potable.
2. LÍNEA DE INVERSIÓN DE ENERGÍA, Y PAGO
POR SERVICIOS AMBIENTALES
ENTIDAD NACIONAL COMPETENTE: MINENERGÍA
Requisitos de energía.

[Página 5]
3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES
Requisitos verdes.`;

describe("partirPorLineasDeInversion", () => {
  const secciones = partirPorLineasDeInversion(ANEXO);

  it("separa la portada y una sección por línea, con títulos de la tabla de contenido", () => {
    expect(secciones.map((s) => [s.id, s.titulo])).toEqual([
      ["00-portada-y-contenido", "Portada y tabla de contenido"],
      ["01-agua-potable-y-saneamiento", "1. LÍNEA DE INVERSIÓN EN AGUA POTABLE Y SANEAMIENTO"],
      ["02-energia-y-pago-por-servicios-ambientales", "2. LÍNEA DE INVERSIÓN DE ENERGÍA, Y PAGO POR SERVICIOS AMBIENTALES"],
      ["03-negocios-verdes", "3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES"],
    ]);
  });

  it("cada sección empieza con su marca de página y sabe qué páginas cubre", () => {
    expect(secciones[1].texto.startsWith("[Página 3]\n1. LÍNEA")).toBe(true);
    expect(secciones[1].texto).toContain("Sigue agua potable.");
    expect(secciones[1].paginas).toEqual([3, 4]);
    // Empieza a mitad de la página 4: se le antepone la marca.
    expect(secciones[2].texto.startsWith("[Página 4]\n2. LÍNEA")).toBe(true);
    expect(secciones[2].paginas).toEqual([4, 4]);
    expect(secciones[3].texto).toBe("[Página 5]\n3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES\nRequisitos verdes.");
  });

  it("no pierde texto", () => {
    const sinMarcas = (t: string) => t.replace(/\[Página \d+\]\n?/g, "").replace(/\s+/g, "");
    expect(sinMarcas(secciones.map((s) => s.texto).join("\n"))).toBe(sinMarcas(ANEXO));
  });

  it("falla si las líneas no van en orden", () => {
    const desordenado = ANEXO.replace("3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES\nRequisitos", "5. LÍNEA DE INVERSIÓN NEGOCIOS VERDES\nRequisitos");
    expect(() => partirPorLineasDeInversion(desordenado)).toThrow(/se esperaba la 3/);
  });
});

describe("slug", () => {
  it("quita tildes y corta en un guion", () => {
    expect(slug("Educación Pública")).toBe("educacion-publica");
    expect(slug("adaptación al cambio climático y gestión del riesgo", 30)).toBe("adaptacion-al-cambio-climatico");
  });
});

describe("fuentes.json", () => {
  const leer = () => JSON.parse(readFileSync(path.join(import.meta.dirname, "../contenido/referencia/fuentes.json"), "utf8"));

  it("es válido", () => {
    expect(() => fuentesSchema.parse(leer())).not.toThrow();
  });

  it("exige motivo para excluir y no admite ids repetidos", () => {
    const base = { archivo: "a.pdf", titulo: "A", tipo: "normativa", version: null, usos: ["chat"], descripcion: "x" };
    expect(fuentesSchema.safeParse({ fuentes: [{ ...base, id: "a", incluir: false }] }).success).toBe(false);
    expect(fuentesSchema.safeParse({ fuentes: [{ ...base, id: "a" }, { ...base, id: "a" }] }).success).toBe(false);
  });
});
