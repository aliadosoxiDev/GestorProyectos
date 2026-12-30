import { describe, expect, it } from "vitest";
import { pasoDelAlcance } from "./aviso-alcance";

const base = { atrasadas: [], ideaPorAprobar: false, sePuede: true };

describe("pasoDelAlcance", () => {
  it("manda primero a lo que está atrás y de donde sale la pieza", () => {
    expect(pasoDelAlcance({ ...base, pieza: "documento", atrasadas: ["documento", "mga", "formatos", "idea"] })).toEqual({ tipo: "antes", piezas: ["idea", "mga"] });
    expect(pasoDelAlcance({ ...base, pieza: "presupuesto", atrasadas: ["presupuesto", "mga", "documento"] })).toEqual({ tipo: "actualizar" });
  });

  it("evalúa los requisitos después de poner al día el presupuesto que lee", () => {
    expect(pasoDelAlcance({ ...base, pieza: "evaluacion", atrasadas: ["presupuesto", "evaluacion"] })).toEqual({ tipo: "antes", piezas: ["presupuesto"] });
    expect(pasoDelAlcance({ ...base, pieza: "evaluacion", atrasadas: ["evaluacion", "documento"] })).toEqual({ tipo: "actualizar" });
  });

  it("espera a que se apruebe la idea nueva, salvo para la idea misma", () => {
    expect(pasoDelAlcance({ ...base, pieza: "formatos", ideaPorAprobar: true })).toEqual({ tipo: "aprobar_idea" });
    expect(pasoDelAlcance({ ...base, pieza: "idea", ideaPorAprobar: true, atrasadas: ["idea"] })).toEqual({ tipo: "actualizar" });
  });

  it("dice que ya no se rehace cuando la etapa no deja", () => {
    expect(pasoDelAlcance({ ...base, pieza: "idea", sePuede: false })).toEqual({ tipo: "cerrada" });
  });
});
