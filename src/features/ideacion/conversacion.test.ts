import { describe, expect, it } from "vitest";
import type { MensajeIdea } from "@/db/schema";
import { cadenaDeVersiones, MAX_MENSAJES_HISTORIA, textoHistoria, type VersionEnCadena } from "./conversacion";

const version = (valores: Partial<VersionEnCadena> & Pick<VersionEnCadena, "id">): VersionEnCadena => ({
  basadaEn: null,
  estado: "rechazada",
  origen: "equipo",
  ajustadaDesdeHilo: false,
  indicaciones: null,
  comentarioRevision: null,
  nombre: null,
  conversacion: [],
  ...valores,
});

const mensaje = (de: MensajeIdea["de"], texto: string, ajuste: string | null = null): MensajeIdea => ({
  id: crypto.randomUUID(),
  de,
  texto,
  en: "2026-12-10T17:00:00Z",
  autor: null,
  ajuste,
});

describe("cadenaDeVersiones", () => {
  it("sigue basadaEn desde la actual hasta la primera, sin incluir la actual ni versiones sueltas", () => {
    const versiones = [
      version({ id: "a" }),
      version({ id: "suelta" }),
      version({ id: "b", basadaEn: "a" }),
      version({ id: "c", basadaEn: "b" }),
    ];
    expect(cadenaDeVersiones("c", versiones).map((v) => v.id)).toEqual(["a", "b"]);
  });

  it("marca las versiones de las que Hugo lanzó la siguiente desde el hilo", () => {
    const versiones = [
      version({ id: "a" }),
      version({ id: "b", basadaEn: "a", origen: "hilo" }),
      version({ id: "c", basadaEn: "b", origen: "revision" }),
    ];
    expect(cadenaDeVersiones("c", versiones).map((v) => [v.id, v.ajustadaDesdeHilo])).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("no se cuelga con un ciclo", () => {
    const versiones = [version({ id: "a", basadaEn: "b" }), version({ id: "b", basadaEn: "a" })];
    expect(cadenaDeVersiones("a", versiones).map((v) => v.id)).toEqual(["b"]);
  });

  it("es vacía para una idea que no viene de otra", () => {
    expect(cadenaDeVersiones("a", [version({ id: "a" })])).toEqual([]);
  });
});

describe("textoHistoria", () => {
  it("es vacío sin versiones anteriores", () => {
    expect(textoHistoria([])).toBe("");
  });

  it("cuenta lo pedido, lo hablado y los ajustes de cada versión", () => {
    const texto = textoHistoria([
      version({
        id: "a",
        nombre: "Dotación de sedes rurales",
        indicaciones: "Enfocarse en la zona rural",
        conversacion: [
          mensaje("equipo", "¿De dónde sale la población?"),
          mensaje("hugo", "Del DANE."),
          mensaje("equipo", "Cámbialo a Planadas"),
          mensaje("hugo", "Listo, lo cambio.", "Localizar el proyecto en Planadas"),
        ],
        comentarioRevision: "Localizar el proyecto en Planadas",
        ajustadaDesdeHilo: true,
      }),
      version({ id: "b", basadaEn: "a", estado: "rechazada", comentarioRevision: "Bajar el alcance" }),
    ]);

    expect(texto).toContain("Versión 1: «Dotación de sedes rurales»");
    expect(texto).toContain("Pedido con que se ideó: Enfocarse en la zona rural");
    expect(texto).toContain("Equipo: ¿De dónde sale la población?");
    expect(texto).toContain("Hugo: Del DANE.");
    expect(texto).toContain("(Hugo lanzó otra versión con este ajuste: Localizar el proyecto en Planadas)");
    // El ajuste lanzado desde el hilo no se repite como revisión.
    expect(texto).not.toContain("El equipo pidió ajustes: Localizar");
    expect(texto).toContain("Versión 2\nEl equipo pidió ajustes: Bajar el alcance");
  });

  it("se queda con los mensajes más recientes y avisa cuántos omitió", () => {
    const muchos = Array.from({ length: MAX_MENSAJES_HISTORIA + 5 }, (_, n) => mensaje("equipo", `m${n}`));
    const texto = textoHistoria([version({ id: "a", conversacion: muchos })]);
    expect(texto).toContain("(5 mensajes anteriores omitidos)");
    expect(texto).not.toContain("Equipo: m4\n");
    expect(texto).toContain(`Equipo: m${MAX_MENSAJES_HISTORIA + 4}`);
  });
});
