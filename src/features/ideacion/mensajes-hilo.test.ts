import { describe, expect, it } from "vitest";
import type { FilaMensajeHilo, MensajeHilo, MensajeIdea } from "@/db/schema";
import { ajusteEnCamino, datosDeMensaje, filaAMensaje, mensajesPendientes, tituloDeHilo } from "./mensajes-hilo";

const AHORA = new Date("2026-12-11T17:00:00Z");
const hace = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000).toISOString();

const mensaje = (id: string, de: MensajeIdea["de"], hiloId: string, minutos: number): MensajeHilo => ({
  id,
  de,
  texto: "Texto",
  en: hace(minutos),
  autor: null,
  ajuste: null,
  hiloId,
  ideacionId: "a",
});

describe("tituloDeHilo", () => {
  it("usa el primer mensaje en una línea y lo recorta", () => {
    expect(tituloDeHilo("  ¿De dónde sale\n la población?  ")).toBe("¿De dónde sale la población?");
    const largo = tituloDeHilo("Busca la cifra de estudiantes matriculados en las sedes rurales de Planadas según el SIMAT");
    expect(largo.length).toBeLessThanOrEqual(60);
    expect(largo.endsWith("…")).toBe(true);
    expect(tituloDeHilo("   ")).toBe("Hilo nuevo");
  });
});

describe("mensajesPendientes", () => {
  it("toma el último mensaje del equipo sin respuesta de cada hilo, del más antiguo al más reciente", () => {
    const pendientes = mensajesPendientes(
      [
        mensaje("a1", "equipo", "a", 9),
        mensaje("b1", "equipo", "b", 8),
        mensaje("a2", "hugo", "a", 7),
        mensaje("c1", "equipo", "c", 5),
        // Uno que lleva demasiado sin respuesta ya no se espera.
        mensaje("d1", "equipo", "d", 30),
      ],
      AHORA,
    );
    expect(pendientes.map((m) => m.id)).toEqual(["b1", "c1"]);
  });
});

describe("ajusteEnCamino", () => {
  const conAjuste = (id: string, hiloId: string, minutos: number, extra: Partial<MensajeHilo> = {}): MensajeHilo => ({
    ...mensaje(id, "hugo", hiloId, minutos),
    ajuste: "Cambiar el alcance a OXI-R",
    ...extra,
  });

  it("vale mientras la versión que Hugo anunció en un hilo no aparece", () => {
    const mensajes = [mensaje("a1", "equipo", "a", 3), conAjuste("a2", "a", 1)];
    expect(ajusteEnCamino(mensajes, "a", AHORA)).toBe(true);
    // La nueva versión ya existe: la última ideación es otra.
    expect(ajusteEnCamino(mensajes, "b", AHORA)).toBe(false);
  });

  it("no vale si Hugo avisó que no la lanzó, si no hubo ajuste o si pasó demasiado", () => {
    expect(ajusteEnCamino([conAjuste("a2", "a", 1), mensaje("a3", "hugo", "a", 0)], "a", AHORA)).toBe(false);
    expect(ajusteEnCamino([conAjuste("a2", "a", 1, { error: true })], "a", AHORA)).toBe(false);
    expect(ajusteEnCamino([mensaje("a2", "hugo", "a", 1)], "a", AHORA)).toBe(false);
    expect(ajusteEnCamino([conAjuste("a2", "a", 5)], "a", AHORA)).toBe(false);
  });

  it("mira el último mensaje de cada hilo", () => {
    expect(ajusteEnCamino([conAjuste("b1", "b", 1), mensaje("a1", "equipo", "a", 0)], "a", AHORA)).toBe(true);
  });
});

describe("filaAMensaje y datosDeMensaje", () => {
  it("guardan aparte lo que tiene columna y devuelven el mismo mensaje", () => {
    const original: MensajeIdea = {
      id: "m",
      de: "hugo",
      texto: "Listo.",
      en: hace(1),
      autor: null,
      respondeA: "e",
      ajuste: null,
      edicion: [{ campo: "problema", indice: null, antes: "a", despues: "b" }],
    };
    const datos = datosDeMensaje(original);
    expect(datos).toEqual({ ajuste: null, edicion: original.edicion });

    const fila: FilaMensajeHilo = {
      id: "m",
      hiloId: "h",
      ideacionId: "i",
      de: "hugo",
      respondeA: "e",
      texto: "Listo.",
      autor: null,
      datos,
      createdAt: new Date(original.en),
    };
    expect(filaAMensaje(fila)).toEqual({ ...original, hiloId: "h", ideacionId: "i" });
  });
});
