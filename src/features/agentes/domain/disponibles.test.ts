import { describe, expect, it } from "vitest";
import { noDisponibles, textoNoDisponibles, type Situacion } from "./disponibles";

const completa: Situacion = {
  estado: "en_formulacion",
  evaluacion: { estado: "esperando_revision", conResultados: true },
  presupuesto: { armando: false, armado: true },
  formulacion: { estado: "esperando_revision", conDocumento: true, redactando: false },
  conModelo: true,
  sinCertificados: null,
};
const fuera = (cambios: Partial<Situacion>) => new Set(noDisponibles({ ...completa, ...cambios }).flatMap((n) => n.herramientas));

describe("herramientas no disponibles", () => {
  it("con todo listo en Formulación solo sobra aprobar la evaluación", () => {
    expect([...fuera({})]).toEqual(["proponerAprobarEvaluacion"]);
  });

  it("en Estructuración sin presupuesto ni documento deja evaluar, corregir requisitos y armar", () => {
    const sin = fuera({ estado: "en_revision", presupuesto: null, formulacion: null });
    for (const h of ["corregirCifras", "estimarCifras", "leerCapitulo", "editarCapitulo", "redactarDocumento", "proponerDeclararListo"]) expect(sin).toContain(h);
    for (const h of ["evaluarExpediente", "armarPresupuesto", "corregirRequisito", "proponerAprobarEvaluacion", "cambiarModeloMga"]) expect(sin).not.toContain(h);
  });

  it("mientras se arma el presupuesto no se tocan sus cifras ni se vuelve a armar", () => {
    const sin = fuera({ presupuesto: { armando: true, armado: true } });
    for (const h of ["corregirCifras", "armarPresupuesto"]) expect(sin).toContain(h);
  });

  it("en Formulación sin documento se puede redactar, y mientras se redacta no", () => {
    expect(fuera({ formulacion: null })).not.toContain("redactarDocumento");
    expect(fuera({ formulacion: { estado: "redactando", conDocumento: false, redactando: true } })).toContain("redactarDocumento");
    expect(fuera({ formulacion: { estado: "redactando", conDocumento: false, redactando: false } })).not.toContain("redactarDocumento");
  });

  it("un documento aprobado se lee pero no se edita", () => {
    const sin = fuera({ formulacion: { estado: "aprobada", conDocumento: true, redactando: false } });
    expect(sin).toContain("editarCapitulo");
    expect(sin).not.toContain("leerCapitulo");
  });

  it("sin paquete de certificados explica el motivo y no lo propone", () => {
    expect(fuera({})).not.toContain("prepararCertificados");
    expect(fuera({ sinCertificados: "En la modalidad ordinaria no hay paquete." })).toContain("prepararCertificados");
  });

  it("con el proyecto cerrado quedan las de leer", () => {
    const sin = fuera({ estado: "radicado" });
    for (const h of ["cambiarModeloMga", "evaluarExpediente", "editarCapitulo"]) expect(sin).toContain(h);
    for (const h of ["leerRequisitos", "leerCapitulo", "leerModeloMga"]) expect(sin).not.toContain(h);
  });

  it("explica cada motivo, y calla si no falta nada", () => {
    expect(textoNoDisponibles([])).toBe("");
    expect(textoNoDisponibles(noDisponibles({ ...completa, conModelo: false }))).toContain("no tiene modelo MGA");
  });
});
