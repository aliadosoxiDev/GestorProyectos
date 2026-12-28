import { describe, expect, it } from "vitest";
import { comandosFiguras, problemaFiguras } from "./figuras-latex";

describe("figuras del LaTeX de Hugo", () => {
  it("pone cada riesgo en su celda y con el color de su producto", () => {
    const tex = comandosFiguras({ riesgos: [{ codigo: "R1", probabilidad: 2, impacto: 3 }, { codigo: "R2", probabilidad: 3, impacto: 1 }] });
    expect(tex).toContain("2 Media & \\cellcolor{hugobajo} & \\cellcolor{hugomedio} & \\cellcolor{hugoalto}R1\\\\");
    expect(tex).toContain("3 Alta & \\cellcolor{hugomedio}R2 & \\cellcolor{hugoalto} & \\cellcolor{hugoalto}\\\\");
    expect(tex).toContain("hugoriesgoR1\\endcsname{\\cellcolor{hugoalto}6, alto}");
  });

  it("anida el organigrama por jefe y escapa los corchetes", () => {
    const tex = comandosFiguras({ organigrama: [{ nombre: "Gerencia", jefe: "Contribuyente" }, { nombre: "Contribuyente", detalle: "[por definir]" }] });
    expect(tex).toContain("[{\\textbf{Contribuyente}\\\\ {[}por definir{]}}, minimum height=\\hugoaltox [{\\textbf{Gerencia}}, minimum height=\\hugoaltoxx ]]");
  });

  it("dibuja los meses y avisa si se usa una figura sin sus datos", () => {
    const tex = comandosFiguras({ cronograma: { meses: 12, actividades: [{ nombre: "Compra & entrega", desde: 2, hasta: 5 }] } });
    expect(tex).toContain("\\gantttitlelist{1,...,12}{1}");
    expect(tex).toContain("\\ganttbar{Compra \\& entrega}{2}{5}");
    expect(tex).toContain("Falta el dato organigrama");
  });

  it("rechaza datos que no cuadran", () => {
    const org = (...o: [string, string?][]) => problemaFiguras({ organigrama: o.map(([nombre, jefe]) => ({ nombre, jefe })) });
    expect(org(["A"], ["B", "A"], ["C", "B"])).toBeNull();
    expect(org(["A"], ["B"])).toContain("uno solo va sin jefe");
    expect(org(["A"], ["B", "X"])).toContain("no está");
    expect(org(["A"], ["B", "C"], ["C", "B"])).toContain("a sí mismo");
    expect(problemaFiguras({ cronograma: { meses: 6, actividades: [{ nombre: "Cierre", desde: 5, hasta: 7 }] } })).toContain("Cierre");
    expect(problemaFiguras({ riesgos: [{ codigo: "R1", probabilidad: 1, impacto: 1 }, { codigo: "R1", probabilidad: 2, impacto: 1 }] })).toContain("dos veces");
  });
});
