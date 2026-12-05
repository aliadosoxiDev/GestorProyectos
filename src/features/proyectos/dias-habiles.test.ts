import { describe, expect, it } from "vitest";
import { dia, diaEnColombia, diasHabilesEntre, domingoDePascua, esDiaHabil, festivos, sumarDiasHabiles } from "./dias-habiles";

const iso = (d: Date) => d.toISOString().slice(0, 10);

describe("festivos", () => {
  it("calcula la Pascua", () => {
    expect(iso(domingoDePascua(2026))).toBe("2026-04-05");
    expect(iso(domingoDePascua(2027))).toBe("2027-03-28");
  });

  it("trae los 18 festivos de 2026 de Colombia", () => {
    // Calendario oficial de festivos de 2026.
    expect([...festivos(2026)].sort()).toEqual([
      "2026-01-01",
      "2026-01-12",
      "2026-03-23",
      "2026-04-02",
      "2026-04-03",
      "2026-05-01",
      "2026-05-18",
      "2026-06-08",
      "2026-06-15",
      "2026-06-29",
      "2026-07-20",
      "2026-08-07",
      "2026-08-17",
      "2026-10-12",
      "2026-11-02",
      "2026-11-16",
      "2026-12-08",
      "2026-12-25",
    ]);
  });
});

describe("días hábiles", () => {
  it("excluye fines de semana y festivos", () => {
    expect(esDiaHabil(dia(2026, 12, 4))).toBe(true); // viernes
    expect(esDiaHabil(dia(2026, 12, 5))).toBe(false); // sábado
    expect(esDiaHabil(dia(2026, 12, 8))).toBe(false); // Inmaculada Concepción
  });

  it("cuenta el plazo desde el día siguiente y salta festivos", () => {
    // Radicado el viernes 4 de diciembre: lunes 7, (martes 8 festivo), miércoles 9.
    expect(iso(sumarDiasHabiles(dia(2026, 12, 4), 2))).toBe("2026-12-09");
    expect(iso(sumarDiasHabiles(dia(2026, 12, 4), 0))).toBe("2026-12-04");
  });

  it("cuenta los días hábiles entre dos fechas", () => {
    expect(diasHabilesEntre(dia(2026, 12, 4), dia(2026, 12, 9))).toBe(2);
    expect(diasHabilesEntre(dia(2026, 12, 9), dia(2026, 12, 4))).toBe(-2);
    expect(diasHabilesEntre(dia(2026, 12, 4), dia(2026, 12, 4))).toBe(0);
  });

  it("toma el día civil de Colombia", () => {
    // 3 a. m. UTC del 5 de diciembre son las 10 p. m. del 4 en Colombia.
    expect(iso(diaEnColombia(new Date("2026-12-05T03:00:00Z")))).toBe("2026-12-04");
  });
});
