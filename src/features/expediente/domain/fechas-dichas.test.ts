import { describe, expect, it } from "vitest";
import { diasDichos, laDijoElEquipo } from "./fechas-dichas";

describe("diasDichos", () => {
  it.each([
    ["La fiducia se constituyó el 31 de mayo de 2026 y la gerencia el 14 de Diciembre", ["05-31", "12-14"]],
    ["arranca 14 dic y cierra el 1ro de marzo", ["12-14", "03-01"]],
    ["del 1 al 15 de febrero de 2027", ["02-15", "02-01"]],
    ["firma 14/12/2026, acta 2027-01-05, visita 3-2-27", ["01-05", "12-14", "02-03"]],
    ["1 enero, 2 febrero, 3 marzo, 4 abril, 5 mayo, 6 junio, 7 julio, 8 agosto, 9 septiembre, 9 setiembre, 10 octubre, 11 noviembre, 12 diciembre", ["01-01", "02-02", "03-03", "04-04", "05-05", "06-06", "07-07", "08-08", "09-09", "10-10", "11-11", "12-12"]],
    ["quedan 3 marcos y 2 mayores", []],
    ["son 14 meses y 15 días hábiles, BPIN 20230214000118", []],
  ])("%s", (texto, dias) => expect([...diasDichos(texto)].sort()).toEqual([...dias].sort()));
});

it("basta con que el equipo haya dado el inicio o el fin", () => {
  const dichos = diasDichos("el 14 de diciembre de 2026");
  expect(laDijoElEquipo({ inicio: "2026-12-14", fin: "2028-02-13" }, dichos)).toBe(true);
  expect(laDijoElEquipo({ inicio: "2026-06-24", fin: "2026-08-23" }, dichos)).toBe(false);
});
