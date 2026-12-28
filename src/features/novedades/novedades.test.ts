import { describe, expect, it } from "vitest";
import { carpetaPorId, piezaPorId } from "@/features/proyectos/domain/escritorio";
import { MAX_DESTACADOS, proyectoEnRuta, publicacionesSinVer, resumirCambios, type Publicacion } from "./domain/publicaciones";
import { NOVEDADES } from "./novedades";

const numeros = (ultima: number | null) => publicacionesSinVer(NOVEDADES, ultima).map((p) => p.numero);

describe("novedades", () => {
  it("van de la más reciente a la más antigua, con números consecutivos desde 1", () => {
    expect(NOVEDADES.map((p) => p.numero)).toEqual(NOVEDADES.map((_, i) => NOVEDADES.length - i));
    const fechas = NOVEDADES.map((p) => p.fecha);
    expect(fechas).toEqual([...fechas].sort().reverse());
  });

  it("cada publicación trae una fecha válida y al menos un cambio", () => {
    for (const p of NOVEDADES) {
      expect(new Date(p.fecha).toISOString().slice(0, 10)).toBe(p.fecha);
      expect(p.cambios.length).toBeGreaterThan(0);
    }
  });

  it("muestra solo lo que la persona no ha visto", () => {
    const ultima = NOVEDADES[0].numero;
    expect(numeros(ultima)).toEqual([]);
    expect(numeros(ultima - 1)).toEqual([ultima]);
    expect(numeros(0)).toHaveLength(NOVEDADES.length);
  });

  it("a quien entra por primera vez le muestra solo la última", () => {
    expect(numeros(null)).toEqual([NOVEDADES[0].numero]);
  });

  it("cada publicación destaca entre uno y tres cambios", () => {
    for (const p of NOVEDADES) {
      const destacados = p.cambios.filter((c) => c.destacado).length;
      expect(destacados).toBeGreaterThan(0);
      expect(destacados).toBeLessThanOrEqual(MAX_DESTACADOS);
    }
  });

  it("los enlaces llevan a carpetas y piezas que existen", () => {
    for (const { lugar, titulo } of NOVEDADES.flatMap((p) => p.cambios)) {
      if (!lugar || lugar === "proyecto") continue;
      expect(carpetaPorId(lugar.carpeta), titulo).toBeDefined();
      if (lugar.pieza) expect(piezaPorId(lugar.carpeta, lugar.pieza), titulo).not.toBeNull();
    }
  });

  it("al juntar publicaciones destaca lo más reciente y no pierde ningún cambio", () => {
    const publicacion = (numero: number): Publicacion => ({
      numero,
      fecha: "2026-12-01",
      cambios: [
        { tipo: "nuevo", titulo: `${numero}a`, texto: "", destacado: true },
        { tipo: "mejora", titulo: `${numero}b`, texto: "" },
        { tipo: "nuevo", titulo: `${numero}c`, texto: "", destacado: true },
      ],
    });
    const { destacados, otros } = resumirCambios([publicacion(2), publicacion(1)]);
    expect(destacados.map((c) => c.titulo)).toEqual(["2a", "2c", "1a"]);
    expect(otros.map((c) => c.titulo)).toEqual(["2b", "1b", "1c"]);
  });

  it("reconoce el proyecto abierto por su ruta", () => {
    const id = "5a106948-1a5f-4884-9a04-9cfc6e700650";
    expect(proyectoEnRuta(`/proyectos/${id}`)).toBe(id);
    expect(proyectoEnRuta(`/proyectos/${id}/mga/evaluacion`)).toBe(id);
    expect(proyectoEnRuta("/proyectos/nuevo")).toBeNull();
    expect(proyectoEnRuta("/novedades")).toBeNull();
  });
});
