import { describe, expect, it } from "vitest";
import { LARGO_MINIMO_RESPUESTA, respuestaDelTurno } from "./respuesta-turno";

const LARGA = `Confirmo el cambio a OXI-R. ${"El Anexo 1 admite la dotación con su componente de apropiación. ".repeat(6)}`.trim();

describe("respuesta del turno", () => {
  it("descarta el anuncio corto antes de una herramienta", () => {
    const turno = respuestaDelTurno();
    turno.escribir("Voy a buscar en el manual.");
    expect(turno.herramienta()).toBe("");
    turno.escribir("Encontré que sí aplica.");
    expect(turno.texto()).toBe("Encontré que sí aplica.");
  });

  it("conserva la respuesta larga aunque después llame a una herramienta", () => {
    expect(LARGA.length).toBeGreaterThanOrEqual(LARGO_MINIMO_RESPUESTA);
    const turno = respuestaDelTurno();
    turno.escribir(LARGA.slice(0, 50));
    turno.escribir(LARGA.slice(50));
    expect(turno.herramienta()).toBe(LARGA);
    turno.escribir("Un detalle del chequeo de pendientes.");
    expect(turno.texto()).toBe(`${LARGA}\n\nUn detalle del chequeo de pendientes.`);
  });

  it("varias herramientas seguidas no borran lo guardado", () => {
    const turno = respuestaDelTurno();
    turno.escribir(LARGA);
    turno.herramienta();
    turno.herramienta();
    expect(turno.texto()).toBe(LARGA);
  });
});
