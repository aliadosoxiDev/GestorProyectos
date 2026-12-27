import { describe, expect, it } from "vitest";
import { citaDelExpediente } from "./cita-expediente";

describe("citaDelExpediente", () => {
  const cita = citaDelExpediente([
    "Cotizaciones/COTIZACIONES ACTUALIZADAS.pdf",
    "Investigacion/Diagnostico y linea base.pdf",
    "Presupuesto de obra del ingeniero/Subs 2 4 Presupesto Gerencia.pdf",
    "Costos/Presupuesto.xlsx",
  ]);

  it("reconoce el documento sin su carpeta", () => {
    expect(cita("Subs 2 4 Presupesto Gerencia.pdf, página 1")).toBe(true);
    expect(cita("GECOLSA COT-000464944-4 (COTIZACIONES ACTUALIZADAS.pdf, páginas 1-3)")).toBe(true);
    expect(cita("COTIZACIONES ACTUALIZADAS, página 1")).toBe(true);
  });

  it("reconoce el documento con otras tildes", () => {
    expect(cita("Investigación/Diagnóstico y línea base.pdf, página 1")).toBe(true);
  });

  it("un nombre de una palabra necesita su carpeta o su extensión", () => {
    expect(cita("Presupuesto.xlsx, fila 3")).toBe(true);
    expect(cita("Costos/Presupuesto, fila 3")).toBe(true);
    expect(cita("Plantilla de presupuesto de la biblioteca")).toBe(false);
  });

  it("la norma, la ficha y lo vacío no son del expediente", () => {
    expect(cita("Manual Operativo v6, página 67")).toBe(false);
    expect(cita(" ")).toBe(false);
    expect(cita(null)).toBe(false);
  });
});
