import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planearCambio, type CambioDeCronograma } from "@/features/expediente/domain/cambio-de-cronograma";
import { hojasConColor } from "@/lib/documentos/hojas-con-color";

/**
 * Los cronogramas inventados con que se comprobó que correr barras no servía
 * solo para el archivo de siempre. Son los mismos pedidos de
 * `fixtures/chat-cronogramas.json`, con la llamada que hizo Hugo y sin modelo.
 * Uno nuevo con otra forma va aquí y allá.
 */
const planear = (archivo: string, cambio: CambioDeCronograma) =>
  planearCambio(hojasConColor(readFileSync(new URL(`./archivos/cronogramas/${archivo}.xlsx`, import.meta.url))), cambio, new Date("2026-12-31T17:00:00Z"));

const plan = (archivo: string, cambio: CambioDeCronograma) => {
  const r = planear(archivo, cambio);
  if ("error" in r) throw new Error(r.error);
  const de = (actividad: string) => r.fechas.find((f) => f.includes(actividad))?.match(/: (\S+ a \S+),/)?.[1];
  return { ...r, de, primerMes: `${r.instrucciones.meses[0].ano}-${r.instrucciones.meses[0].mes}` };
};
const sigue = (actividad: string) => ({ actividad, cuales: "las que siguen" }) as const;
const todas = (actividad: string) => ({ actividad, cuales: "todas" }) as const;

describe("cronogramas con otra forma", () => {
  it("vía: una columna por mes, y se corre lo que depende de la obra", () => {
    const r = plan("Cronograma via La Palma", { actividades: [{ actividad: "2.1", inicio: "2027-05-03" }], correrDemasCon: sigue("2.1") });
    expect(r.de("«2.1")).toBe("2027-05-03 a 2027-11-02");
    expect(r.de("«1.1")).toBe("2027-01-01 a 2027-02-28");
    expect(r.seQuedaron).toHaveLength(2);
    expect(r.instrucciones.filas.find((f) => f.fila === 4)!.barras[0].columnas).toHaveLength(6);
  });

  it("acueducto: sin numerar, con la cuadrícula pintada, y se adelanta", () => {
    const r = plan("Plan de trabajo acueducto", { actividades: [{ actividad: "Apertura de la licitación", inicio: "2027-04-05" }], correrDemasCon: todas("Apertura de la licitación") });
    expect(r.de("Entrega a la comunidad")).toBe("2027-10-19 a 2027-10-25");
    expect(r.cortadas).toEqual([]);
  });

  it("hospital: con franjas, y se mueve una sola", () => {
    const r = plan("Cronograma dotacion hospital", { actividades: [{ actividad: "2.2", inicio: "2027-07-12", fin: "2027-07-25" }] });
    expect(r.de("«2.2")).toBe("2027-07-12 a 2027-07-25");
    expect(r.de("«2.3")).toBe("2027-07-01 a 2027-09-30");
  });

  it("parque: la obra se alarga", () => {
    const r = plan("Cronograma parque lineal", { actividades: [{ actividad: "2.1", inicio: "2027-05-01", fin: "2027-12-31" }], correrDemasCon: sigue("2.1") });
    expect([r.de("«1.2"), r.de("«2.2"), r.de("«3.2")]).toEqual(["2027-04-01 a 2027-04-30", "2027-11-01 a 2027-12-31", "2028-01-15 a 2028-02-14"]);
  });

  it("comedor: marcado con X", () => {
    const r = plan("Cronograma comedor escolar", { actividades: [{ actividad: "1.1", inicio: "2027-03-01" }], correrDemasCon: todas("1.1") });
    expect(r.de("«1.3")).toBe("2027-05-15 a 2027-10-14");
    expect(r.instrucciones.filas.every((f) => f.vacia === null && f.barras[0].modelo.marca)).toBe(true);
  });

  it("puente: con x, franjas pintadas y una columna a la derecha", () => {
    const r = plan("Programacion puente El Salado", { actividades: [{ actividad: "1.2", inicio: "2027-04-05" }], correrDemasCon: sigue("1.2") });
    expect(r.de("«2.2")).toBe("2027-09-22 a 2027-11-14");
    expect(r.seQuedaron).toEqual([expect.stringContaining("«1.1")]);
  });

  it("escuela de música: meses con su nombre completo, y se adelanta", () => {
    const r = plan("Escuela de musica", { actividades: [{ actividad: "Clases (5 meses)", inicio: "2027-08-02" }], correrDemasCon: sigue("Clases (5 meses)") });
    expect(r.de("Clases")).toBe("2027-08-02 a 2028-01-01");
    expect(r.seQuedaron).toHaveLength(3);
  });

  it("granja solar: chulos sobre el color y textos dentro de una barra", () => {
    const r = plan("Granja solar", { actividades: [{ actividad: "1.3", inicio: "2027-05-01", fin: "2027-10-31" }], correrDemasCon: sigue("1.3") });
    expect(r.de("«1.5")).toBe("2027-11-01 a 2027-11-30");
    expect(r.textosQuietos).toEqual([expect.stringMatching(/«Fase 1», «Fase 2»/)]);
  });

  it("vacunación: X con una columna por mes", () => {
    const r = plan("Plan de vacunacion", { actividades: [{ actividad: "1.3", inicio: "2027-06-01" }], correrDemasCon: todas("1.3") });
    expect(r.primerMes).toBe("2027-3");
    expect(r.de("«1.4")).toBe("2027-10-01 a 2027-10-31");
  });

  it("biblioteca: sin año en los meses, dice que va con código", () => {
    expect(planear("Cronograma biblioteca", { actividades: [{ actividad: "2.1", inicio: "2027-04-01" }] })).toMatchObject({ conCodigo: true });
  });
});
