import { describe, expect, it } from "vitest";
import { primeraEtapa } from "@/features/catalogos/exigencia-requisitos";
import { esExigible, etapaDelProyecto, resultadosEnEtapa, veredictoEnEtapa } from "./exigencia";
import { cumplimientoDe } from "./pasos";

describe("etapaDelProyecto", () => {
  it("agrupa los estados en las etapas del ciclo y desde listo exige todo", () => {
    expect(etapaDelProyecto("ideacion")).toBe("ideacion");
    expect(etapaDelProyecto("en_revision")).toBe("estructuracion");
    expect(etapaDelProyecto("en_formulacion")).toBe("formulacion");
    expect(etapaDelProyecto("listo")).toBe("radicacion");
    expect(etapaDelProyecto("radicado")).toBe("radicacion");
  });
});

describe("esExigible", () => {
  it("en un proyecto propio, solo desde su etapa", () => {
    const enEstructuracion = { estado: "expediente" as const, origen: "propio" as const };
    expect(esExigible("estructuracion", enEstructuracion)).toBe(true);
    expect(esExigible("formulacion", enEstructuracion)).toBe(false);
    expect(esExigible("radicacion", { estado: "en_formulacion", origen: "propio" })).toBe(false);
    expect(esExigible("radicacion", { estado: "listo", origen: "propio" })).toBe(true);
  });

  it("a un proyecto externo se le exige todo desde el principio", () => {
    expect(esExigible("radicacion", { estado: "expediente", origen: "externo" })).toBe(true);
  });

  it("un proyecto sin origen se trata como propio", () => {
    expect(esExigible("formulacion", { estado: "expediente", origen: null })).toBe(false);
  });
});

describe("veredictoEnEtapa", () => {
  const contexto = { estado: "en_evaluacion" as const, origen: "propio" as const };

  it("lo que falta de un requisito que aún no se exige es pendiente", () => {
    expect(veredictoEnEtapa("no_cumple", "radicacion", contexto)).toBe("pendiente");
    expect(veredictoEnEtapa("parcial", "formulacion", contexto)).toBe("pendiente");
  });

  it("lo que cumple o no aplica se queda como está, y lo exigible que falta sigue incumplido", () => {
    expect(veredictoEnEtapa("cumple", "radicacion", contexto)).toBe("cumple");
    expect(veredictoEnEtapa("no_aplica", "radicacion", contexto)).toBe("no_aplica");
    expect(veredictoEnEtapa("no_cumple", "estructuracion", contexto)).toBe("no_cumple");
  });
});

describe("resultadosEnEtapa", () => {
  it("cuenta los pendientes aparte y fuera del porcentaje, sin perder el veredicto del evaluador", () => {
    const resultados = resultadosEnEtapa(
      [
        { veredicto: "cumple" as const, requisito: { exigibleDesde: "estructuracion" as const } },
        { veredicto: "no_cumple" as const, requisito: { exigibleDesde: "estructuracion" as const } },
        { veredicto: "no_cumple" as const, requisito: { exigibleDesde: "radicacion" as const } },
      ],
      { estado: "expediente", origen: "propio" },
    );
    expect(resultados.map((r) => [r.veredicto, r.veredictoEvaluador])).toEqual([
      ["cumple", "cumple"],
      ["no_cumple", "no_cumple"],
      ["pendiente", "no_cumple"],
    ]);
    expect(cumplimientoDe(resultados)).toMatchObject({ cumplen: 1, faltan: 1, pendientes: 1, evaluables: 2, porcentaje: 50 });
  });
});

describe("primeraEtapa", () => {
  it("la más temprana del ciclo, o null sin etapas", () => {
    expect(primeraEtapa(["radicacion", "formulacion"])).toBe("formulacion");
    expect(primeraEtapa([])).toBeNull();
  });
});
