import { describe, expect, it } from "vitest";
import { lineaInversion } from "@/db/schema";
import { partirPorLineasDeInversion, seccionDeLinea, slugSeccion } from "../domain/anexo-1";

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

  it("lee la versión de la ART con barra tras el número y la tabla de contenido sin guiones", () => {
    const art = ANEXO.replace("3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES\nRequisitos", "3. | LÍNEA DE INVERSIÓN NEGOCIOS VERDES\nRequisitos")
      .replace("3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES __ 5", "3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES 5");
    expect(partirPorLineasDeInversion(art).map((s) => s.titulo)).toContain("3. LÍNEA DE INVERSIÓN NEGOCIOS VERDES");
  });
});

describe("slugSeccion", () => {
  it("quita tildes y corta en un guion", () => {
    expect(slugSeccion("Educación Pública")).toBe("educacion-publica");
    expect(slugSeccion("adaptación al cambio climático y gestión del riesgo", 30)).toBe("adaptacion-al-cambio-climatico");
  });
});

describe("seccionDeLinea", () => {
  const titulos = [
    "Portada y tabla de contenido",
    "1. LÍNEA DE INVERSIÓN EN AGUA POTABLE Y SANEAMIENTO BÁSICO",
    "2. LÍNEA DE INVERSIÓN EN ENERGÍA",
    "3. LÍNEA DE INVERSIÓN EN SALUD",
    "4. LÍNEA DE INVERSIÓN DE EDUCACIÓN PÚBLICA",
    "5. LÍNEA DE INVERSIÓN EN BIENES PÚBLICOS RURALES",
    "6. LÍNEA DE INVERSIÓN DE ADAPTACIÓN AL CAMBIO CLIMÁTICO Y GESTIÓN DEL RIESGO",
    "7. LÍNEA DE INVERSIÓN DE TECNOLOGÍAS DE LA INFORMACIÓN Y LAS COMUNICACIONES",
    "8. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA DE TRANSPORTE",
    "9. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA CULTURAL",
    "10. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA DEPORTIVA",
    "11. LÍNEA DE INVERSIÓN DE SEGURIDAD ALIMENTARIA",
    "12. LÍNEA DE INVERSIÓN DE NEGOCIOS VERDES",
    "13. LÍNEA DE INVERSIÓN DE JUSTICIA",
    "14. LÍNEA DE INVERSIÓN DE INFRAESTRUCTURA TURÍSTICA",
  ];
  const secciones = titulos.map((titulo, i) => ({ id: i === 0 ? "00-portada-y-contenido" : `${String(i).padStart(2, "0")}-${slugSeccion(titulo)}`, titulo }));

  it("encuentra la sección de cada línea por su tema, una distinta para cada una", () => {
    const halladas = lineaInversion.enumValues.map((linea) => seccionDeLinea(secciones, linea)?.id);
    expect(halladas.every(Boolean)).toBe(true);
    expect(new Set(halladas).size).toBe(halladas.length);
  });

  it("no confunde la portada con una línea ni inventa la que el anexo no trae", () => {
    const sinCultura = secciones.filter((s) => !s.titulo.includes("CULTURAL"));
    expect(seccionDeLinea(sinCultura, "cultura")).toBeUndefined();
    expect(seccionDeLinea([secciones[0]], "agua_saneamiento")).toBeUndefined();
  });
});
